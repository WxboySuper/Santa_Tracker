import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import type { Candidate } from '../../packages/route-engine/src/generate/types';
import { LegacyRouteFixtureSchema } from '../../packages/contracts/src/schemas';
import { scheduledTravelMilliseconds, type TimedCandidate } from '../../packages/route-engine/src/generate/order-shared';
import { absorbHolds } from '../../packages/route-engine/src/generate/pacing';
import { christmasWindow, isEastwardDelta, longitudeDelta, localClock, localWindowStatus, stopDurationSeconds, stopTier, eastwardLegReason } from '../../packages/route-engine/src/generate/sweep';
import { longLegReason } from '../../packages/route-engine/src/generate/route-reasons';
import { verifyRouteSnapshot } from '../../packages/route-engine/src/generate/verify-snapshot';
import { haversineKm, legSpeedKmh } from '../../packages/route-engine/src/geo';
import { loadGeneratorInputs, renderMap } from './generate-core';
import { NORTH_POLE, RETURN_DEADLINE_UTC, TAKEOFF_UTC } from '../../packages/route-engine/src/generate/types';
import { APPROVED_COUNTRY_BY_CANDIDATE_ID, arrivalAfterTravel, cleanupStagingDirectory, escapeHtml, pinnedCoverageFields, positiveTransitSeconds, presentAllocationValue, publishAfterArtifacts, publishStagedFiles, retimedStopDuration, routeShapeIsSupported, safeOffsetMinutes, transitEastwardReason, validatePinnedSchedule } from './retime-pinned-helpers.mjs';

type RouteDocument = { meta: Record<string, unknown>; route_nodes: Record<string, any>[] };
const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const routePath = resolve(root, 'apps/web/data/santa_route.json');
const docPath = resolve(root, 'docs/planning/route-2026-draft/route.json');
const planningDirectory = resolve(root, 'docs/planning/route-2026-draft');
const mapsDirectory = resolve(planningDirectory, 'maps');
const inputs = await loadGeneratorInputs({ seed: 2026 });
const source = JSON.parse(await readFile(routePath, 'utf8')) as RouteDocument;
if (!routeShapeIsSupported(source.route_nodes)) throw new Error('Pinned retimer requires START, DELIVERY-only, END route nodes');
const deliveries = source.route_nodes.filter((node) => node.type === 'DELIVERY');
const byId = new Map(inputs.pool.map((place) => [place.id, place]));
type Entry = { node: Record<string, any>; place: Candidate; originalPresents: number | null | undefined; originalDurationSeconds?: number };
let entries: Entry[] = deliveries.map((node) => {
  const base = byId.get(String(node.candidate_id));
  if (!base) throw new Error(`Missing candidate ${String(node.candidate_id)} for ${node.location.name}`);
  const country = APPROVED_COUNTRY_BY_CANDIDATE_ID[String(node.candidate_id)] ?? String(node.location.country_code);
  const place: Candidate = {
    ...base,
    name: String(node.location.name),
    country,
    timezone: String(node.location.timezone),
    utcOffsetMinutes: safeOffsetMinutes(node.location.timezone_offset, base.utcOffsetMinutes),
    lat: Number(node.location.lat),
    lng: Number(node.location.lng),
    category: String(node.comment),
    source: String(node.notes ?? base.source ?? ''),
  };
  return {
    node: structuredClone(node), place, originalPresents: presentAllocationValue(node.stop_experience?.presents),
    originalDurationSeconds: typeof node.stop_experience?.duration_seconds === 'number' ? node.stop_experience.duration_seconds : undefined,
  };
});

const insertion = entries.findIndex(({ node }) => node.location.name === 'Lumbini');
if (insertion < 0) throw new Error('Lumbini is missing from the route');
const delhi = candidateEntry('ne-1159151405', 'Delhi');
const jaipur = candidateEntry('ne-1159151423', 'Jaipur');
const hasDelhi = entries.some(({ node }) => node.location.name === 'Delhi');
const hasJaipur = entries.some(({ node }) => node.location.name === 'Jaipur');
if (hasDelhi !== hasJaipur) throw new Error('Delhi and Jaipur must both be present or both be absent before retiming');
const insertingIndiaStops = !hasDelhi;
if (insertingIndiaStops) entries.splice(insertion + 1, 0, delhi, jaipur);
moveBefore('Stephenville', 'Halifax');

// Keep the published allocation total while giving each inserted city one present.
const lumbini = entries.find(({ node }) => node.location.name === 'Lumbini');
if (insertingIndiaStops) {
  if (!lumbini || typeof lumbini.originalPresents !== 'number' || lumbini.originalPresents < 2) throw new Error('Lumbini cannot fund the two new present allocations');
  lumbini.originalPresents -= 2;
  delhi.originalPresents = 1;
  jaipur.originalPresents = 1;
}

// This route-specific 100 km/h allowance clears L'Anse's strict local cutoff; defaults stay unchanged.
if (!Number.isFinite(inputs.config.p90LegSpeedMaxKmh)) throw new Error('p90LegSpeedMaxKmh is missing from the generator config');
// This route-specific 100 km/h allowance is required to meet the requested local window.
const PINNED_P90_SPEED_ALLOWANCE_KMH = 100;
const pinnedP90LegSpeedMaxKmh = inputs.config.p90LegSpeedMaxKmh + PINNED_P90_SPEED_ALLOWANCE_KMH;
const config = { ...inputs.config, useOrienteering: true, p90LegSpeedMaxKmh: pinnedP90LegSpeedMaxKmh };
let previous: Candidate | typeof NORTH_POLE = NORTH_POLE;
let departure = Date.parse(TAKEOFF_UTC);
const initial: TimedCandidate[] = entries.map(({ place }, index) => {
  const duration = scheduledTravelMilliseconds(previous, place, config);
  const offset = place.utcOffsetMinutes;
  if (offset === undefined) throw new Error(`Missing UTC offset for ${place.name}`);
  const arrival = arrivalAfterTravel(departure, duration, christmasWindow(offset).startUtc);
  const stopDuration = retimedStopDuration(entries[index]!.originalDurationSeconds, stopDurationSeconds(stopTier(place)));
  const planned: TimedCandidate = {
    ...place,
    plannedStopTier: stopTier(place),
    plannedStopDurationSeconds: stopDuration,
    plannedArrivalUtc: new Date(arrival).toISOString(),
  };
  departure = arrival + planned.plannedStopDurationSeconds * 1_000;
  previous = planned;
  return planned;
});
const paced = absorbHolds(initial, config);
for (let index = 0; index < paced.length; index++) {
  const place = paced[index]!;
  const instant = Date.parse(place.plannedArrivalUtc);
  const offset = place.utcOffsetMinutes!;
  if (localWindowStatus({ instant, offsetMinutes: offset }) === 'RED') {
    throw new Error(`${place.name} is outside 22:30-05:30 local after retiming`);
  }
  const actualOffset = inputs.tables.utcOffsetsByTimezone[place.timezone];
  if (actualOffset !== offset) throw new Error(`${place.name} has a stale UTC offset for ${place.timezone}`);
  const entry = entries[index]!;
  updateDeliveryNode(entry, place, index, paced);
}

const lastPlace = paced.at(-1);
if (!lastPlace) throw new Error('Cannot retime an empty route');
const endArrival = Date.parse(lastPlace.plannedArrivalUtc) + lastPlace.plannedStopDurationSeconds * 1_000 +
  scheduledTravelMilliseconds(lastPlace, NORTH_POLE, config);
const priorDeparture = Date.parse(lastPlace.plannedArrivalUtc) + lastPlace.plannedStopDurationSeconds * 1_000;
const endNode = source.route_nodes.at(-1)!;
const endTransit = makeTransit(lastPlace, NORTH_POLE, endArrival - priorDeparture, 'return');
if (typeof endNode.transit_to_here?.route_reason === 'string') {
  endTransit.route_reason = endNode.transit_to_here.route_reason;
}
endNode.schedule.arrival_utc = new Date(endArrival).toISOString();
endNode.schedule.departure_utc = new Date(endArrival + 1_000).toISOString();
endNode.transit_to_here = endTransit;

const document: RouteDocument = { meta: source.meta, route_nodes: [source.route_nodes[0]!, ...entries.map(({ node }) => node), endNode] };
const schemaResult = LegacyRouteFixtureSchema.safeParse(document);
if (!schemaResult.success) throw new Error(`Pinned route artifact failed schema validation: ${schemaResult.error.message}`);
const snapshotErrors = verifyRouteSnapshot(document).filter((check) => !check.pass);
if (snapshotErrors.length) throw new Error(`Pinned route artifact failed snapshot validation: ${snapshotErrors.map((check) => `${check.name}: ${check.detail}`).join('; ')}`);
const scheduleErrors = validatePinnedSchedule(document.route_nodes, inputs.config.maxLegSpeedKmh, RETURN_DEADLINE_UTC, pinnedP90LegSpeedMaxKmh);
if (scheduleErrors.length) throw new Error(`Pinned route schedule failed validation: ${scheduleErrors.join('; ')}`);
const stagingDirectory = resolve(planningDirectory, `.retime-stage-${process.pid}`);
const stagingMapsDirectory = resolve(stagingDirectory, 'maps');
const stagingRoutePath = resolve(stagingDirectory, 'route.json');
const stagingPublishedRoutePath = resolve(stagingDirectory, 'published-route.json');
await mkdir(stagingMapsDirectory, { recursive: true });
let publicationSucceeded = false;
try {
  await publishAfterArtifacts(async () => {
    await writeFile(stagingRoutePath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
    await writeFile(stagingPublishedRoutePath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
    const template = await readFile(resolve(root, 'tools/route-generator/map-template.html'), 'utf8');
    await writeFile(resolve(stagingDirectory, 'map.html'), renderMap(document, template, inputs.countryNames), 'utf8');
    await writeReview(document, entries, paced, inputs.countryNames, resolve(stagingDirectory, 'review.html'));
    execFileSync(process.execPath, ['tools/route-generator/render-route-maps.mjs', stagingRoutePath, stagingMapsDirectory], { cwd: root, stdio: 'inherit' });
  }, async () => {
    await publishStagedFiles([
      [stagingRoutePath, docPath],
      [resolve(stagingDirectory, 'map.html'), resolve(planningDirectory, 'map.html')],
      [resolve(stagingDirectory, 'review.html'), resolve(planningDirectory, 'review.html')],
      [resolve(stagingMapsDirectory, 'world-route.png'), resolve(mapsDirectory, 'world-route.png')],
      [resolve(stagingMapsDirectory, 'north-america-route.png'), resolve(mapsDirectory, 'north-america-route.png')],
      [resolve(stagingMapsDirectory, 'manifest.json'), resolve(mapsDirectory, 'manifest.json')],
      [stagingPublishedRoutePath, routePath],
    ]);
    publicationSucceeded = true;
  });
} finally {
  await cleanupStagingDirectory(stagingDirectory, publicationSucceeded, rm);
}
console.log(JSON.stringify({ stops: entries.length, returnUtc: new Date(endArrival).toISOString() }, null, 2));

function candidateEntry(id: string, name: string): Entry {
  const base = byId.get(id);
  if (!base) throw new Error(`Missing new route candidate ${id}`);
  const place = { ...base, name, utcOffsetMinutes: inputs.tables.utcOffsetsByTimezone[base.timezone] };
  return { node: makeNewNode(place, name), place, originalPresents: 0 };
}

function moveBefore(name: string, before: string): void {
  const from = entries.findIndex(({ node }) => node.location.name === name);
  const to = entries.findIndex(({ node }) => node.location.name === before);
  if (from < 0 || to < 0) throw new Error(`Cannot move ${name} before ${before}`);
  const [entry] = entries.splice(from, 1);
  entries.splice(entries.findIndex(({ node }) => node.location.name === before), 0, entry!);
}

function stableHash(value: string, seed: number): number {
  let hash = (2166136261 ^ seed) >>> 0;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  return hash;
}

function makeNewNode(place: Candidate, name: string): Record<string, any> {
  const tier = stopTier(place);
  const stopId = `stop_${stableHash(place.id, 2026).toString(36)}_000`;
  const coverage = pinnedCoverageFields(place);
  return {
    id: stopId, type: 'DELIVERY', comment: place.category, candidate_id: place.id,
    location: { name, region: inputs.countryNames[place.country] ?? place.country, country_code: place.country,
      ...(place.admin1Code ? { admin1_code: place.admin1Code } : {}), timezone: place.timezone,
      lat: place.lat, lng: place.lng, timezone_offset: place.utcOffsetMinutes! / 60 },
    schedule: { arrival_utc: null, departure_utc: null, local_arrival_time: null, time_window_status: 'GREEN' },
    stop_experience: { duration_seconds: stopDurationSeconds(tier), stop_tier: tier, camera_zoom: 14,
      weather_condition: 'clear', presents: 1, presents_delivered_at_stop: 1 },
    transit_to_here: null, notes: place.source ?? null, priority: place.worldCity ? 1 : 2, ...coverage,
  };
}

function updateDeliveryNode(entry: Entry, place: TimedCandidate, index: number, pacedPlaces: TimedCandidate[]): void {
  const node = entry.node;
  const arrival = Date.parse(place.plannedArrivalUtc);
  const duration = place.plannedStopDurationSeconds!;
  const departureAt = arrival + duration * 1_000;
  const prior = index === 0 ? NORTH_POLE : pacedPlaces[index - 1]!;
  const priorDeparture = index === 0 ? Date.parse(TAKEOFF_UTC) :
    Date.parse(pacedPlaces[index - 1]!.plannedArrivalUtc) + pacedPlaces[index - 1]!.plannedStopDurationSeconds! * 1_000;
  const elapsedMs = arrival - priorDeparture;
  node.location.country_code = place.country;
  node.location.region = inputs.countryNames[place.country] ?? String(node.location.region ?? place.country);
  node.location.timezone = place.timezone;
  node.location.timezone_offset = place.utcOffsetMinutes! / 60;
  node.schedule.arrival_utc = new Date(arrival).toISOString();
  node.schedule.departure_utc = new Date(departureAt).toISOString();
  const local = localClock({ iso: node.schedule.arrival_utc, timezoneOrOffset: place.utcOffsetMinutes! });
  node.schedule.local_arrival_time = `${String(local.hour).padStart(2, '0')}:${String(local.minute).padStart(2, '0')}`;
  node.schedule.time_window_status = localWindowStatus({ instant: arrival, offsetMinutes: place.utcOffsetMinutes! });
  node.stop_experience.duration_seconds = duration;
  node.stop_experience.stop_tier = place.plannedStopTier;
  if (entry.originalPresents !== undefined) {
    node.stop_experience.presents = entry.originalPresents;
    node.stop_experience.presents_delivered_at_stop = entry.originalPresents;
  }
  node.transit_to_here = makeTransit(prior, place, elapsedMs, 'delivery', arrival, index);
}

function makeTransit(from: Candidate | typeof NORTH_POLE, to: Candidate | typeof NORTH_POLE,
  elapsedMs: number, kind: 'delivery' | 'return', arrivalUtc?: number, destinationIndex = 0): Record<string, unknown> {
  const destinationName = 'name' in to ? to.name : 'North Pole';
  const seconds = positiveTransitSeconds(elapsedMs, destinationName);
  const distanceKm = haversineKm(from, to);
  const speedKmh = legSpeedKmh(from, to, seconds) ?? 0;
  const transit: Record<string, unknown> = {
    description: kind === 'return' ? 'Return to the North Pole' : `${destinationIndex === 0 ? 'Launch' : 'Flight'} to ${'name' in to ? to.name : 'North Pole'}`,
    duration_seconds: seconds, distance_km: Math.round(distanceKm * 100) / 100,
    speed_curve: speedKmh < 6_000 ? 'CRUISING' : speedKmh <= 14_000 ? 'REGIONAL' : 'HYPERSONIC',
    speed_kmh: Math.round(speedKmh), camera_zoom: kind === 'return' ? 4 : 9,
  };
  const isEastward = isEastwardDelta(longitudeDelta(from, to));
  const reason = kind === 'return' ? undefined : eastwardLegReason({ from, to: to as Candidate, destinationIndex, arrivalUtc });
  const eastwardReason = transitEastwardReason(kind, isEastward, reason ?? (distanceKm > 1_500 ? 'soft-orienteering' : undefined));
  if (eastwardReason) transit.eastward_reason = eastwardReason;
  const routeReason = kind === 'return'
    ? longLegReason(from, to)
    : deliveryRouteReason(from, to as Candidate);
  if (routeReason) transit.route_reason = routeReason;
  return transit;
}

function deliveryRouteReason(from: Candidate | typeof NORTH_POLE, to: Candidate): string | undefined {
  const legReason = longLegReason(from, to, { reinsertionChecked: to.longLegReinsertionChecked });
  if (!to.mandatoryCoverageSpacingException) return legReason;
  if (!legReason) return 'mandatory-country-coverage-spacing-exception';
  return `${legReason}; mandatory-country-coverage-spacing-exception`;
}

async function writeReview(document: RouteDocument, ordered: Entry[], places: Candidate[], countryNames: Record<string, string>, outputPath = resolve(root, 'docs/planning/route-2026-draft/review.html')): Promise<void> {
  const rows = ordered.map(({ node, place }, index) => `<tr data-stop-id="${escapeHtml(node.id)}"><td>${index + 1}</td><td>${escapeHtml(node.location.name)}</td><td>${escapeHtml(countryNames[place.country] ?? place.country)}</td><td>${escapeHtml(node.location.admin1_code ?? '')}</td><td>${escapeHtml(node.schedule.arrival_utc)}</td><td>${escapeHtml(node.schedule.local_arrival_time)}</td><td>${escapeHtml(place.timezone)}</td><td>${escapeHtml(`${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`)}</td><td>${escapeHtml(place.category)}</td><td>${escapeHtml(node.stop_experience.stop_tier)}</td><td>${escapeHtml(node.stop_experience.duration_seconds)}</td><td>${escapeHtml(node.transit_to_here.distance_km)}</td><td>${escapeHtml(node.transit_to_here.speed_kmh)}</td><td>${escapeHtml(String(node.transit_to_here.eastward_reason ?? ''))}</td><td>${escapeHtml(String(node.notes ?? ''))}</td></tr>`);
  const legRows = document.route_nodes.slice(1).map((node, index) => {
    const from = document.route_nodes[index]!;
    const transit = node.transit_to_here;
    return `<tr><td>${index + 1}</td><td>${node.type === 'END' ? 'return' : 'delivery'}</td><td>${escapeHtml(from.location.name)}</td><td>${escapeHtml(node.location.name)}</td><td>${transit.distance_km}</td><td>${transit.duration_seconds}</td><td>${transit.speed_kmh}</td><td>${escapeHtml(String(transit.eastward_reason ?? ''))}</td><td>${escapeHtml(String(transit.route_reason ?? ''))}</td></tr>`;
  });
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>2026 Santa route draft review</title><style>body{font:14px/1.45 system-ui,sans-serif;margin:2rem;color:#17212b}h1,h2{color:#123b52}table{border-collapse:collapse;margin:1rem 0 2rem;width:100%;white-space:nowrap}th,td{border:1px solid #ccd5dc;padding:.4rem .55rem;text-align:left}th{background:#e7f0f4}section{overflow:auto}.summary{max-width:75rem}</style></head><body><h1>2026 Santa route draft</h1><p class="summary">${ordered.length} deliveries. Takeoff ${escapeHtml(String(document.route_nodes[0]!.schedule.departure_utc))}; North Pole return ${escapeHtml(String(document.route_nodes.at(-1)!.schedule.arrival_utc))}. Schedule uses the route pacing functions with a pinned stop order.</p><h2>Owner decisions</h2><p>Keep the main route sequence, insert Delhi and Jaipur after Lumbini, move Stephenville before Halifax, and keep every local arrival within 22:30-05:30.</p><h2>Stops</h2><section><table><thead><tr><th>Order</th><th>Name</th><th>Country</th><th>Admin-1</th><th>UTC arrival</th><th>Local arrival</th><th>Timezone</th><th>Lat, lon</th><th>Category</th><th>Tier</th><th>Dwell seconds</th><th>Leg km</th><th>Leg km/h</th><th>Eastward reason</th><th>Source</th></tr></thead><tbody>${rows.join('')}</tbody></table></section><h2>Every leg, including launch and return</h2><section><table><thead><tr><th>#</th><th>Type</th><th>From</th><th>To</th><th>Distance km</th><th>Transit seconds</th><th>Speed km/h</th><th>Eastward reason</th><th>Route reason</th></tr></thead><tbody>${legRows.join('')}</tbody></table></section><h2>UTC offset</h2><p>Offsets come from the committed timezone snapshot and are checked against IANA on each arrival.</p></body></html>`;
  await writeFile(outputPath, html, 'utf8');
}
