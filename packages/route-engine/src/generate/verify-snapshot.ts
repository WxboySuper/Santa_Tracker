import { LegacyRouteFixtureSchema, type LegacyRouteNode } from '@santa-tracker/contracts';
import { haversineKm, legSpeedKmh } from '../geo';
import { PRESENTS_TOTAL } from '../stats';
import type { AuditCheck } from './audit';
import { localClock, localWindowStatus } from './sweep';
import { ianaOffsetMinutesAt } from './timezone';

const SPACING_EXCEPTION = 'mandatory-country-coverage-spacing-exception';
const MAX_DELIVERY_KM = 5_000;
const MAX_SPEED_KMH = 25_000;
const MIN_SEPARATION_KM = 20;

function check(name: string, failures: string[], detail: string): AuditCheck {
  return { name, pass: failures.length === 0, detail: failures.length ? failures.join(' | ') : detail };
}

function flightChecks(nodes: LegacyRouteNode[]): AuditCheck[] {
  const chronology: string[] = [];
  const transit: string[] = [];
  const speed: string[] = [];
  const distance: string[] = [];
  const holds: string[] = [];
  for (const [index, node] of nodes.entries()) {
    const departure = Date.parse(node.schedule.departure_utc ?? '');
    const arrival = Date.parse(node.schedule.arrival_utc ?? '');
    const name = node.location.name;
    const previous = nodes[index - 1];
    if (!previous) {
      if (node.type !== 'START' || !Number.isFinite(departure)) chronology.push(name);
      continue;
    }
    const gap = (arrival - Date.parse(previous.schedule.departure_utc ?? '')) / 1_000;
    if (!(gap > 0 && departure > arrival)) chronology.push(name);
    const recorded = node.transit_to_here?.duration_seconds ?? NaN;
    if (gap !== recorded) transit.push(`${name} (${gap}s elapsed, ${recorded}s recorded)`);
    const realSpeed = legSpeedKmh(previous.location, node.location, gap);
    if (realSpeed === null || realSpeed > MAX_SPEED_KMH) speed.push(name);
    const km = haversineKm(previous.location, node.location);
    if (node.type === 'DELIVERY' && previous.type === 'DELIVERY' && km > MAX_DELIVERY_KM) {
      distance.push(`${previous.location.name} â†’ ${name} (${Math.round(km)} km)`);
    }
    const hold = node.transit_to_here?.hold_seconds;
    if (hold !== undefined && (!(hold > 0 && hold < gap) ||
      (legSpeedKmh(previous.location, node.location, gap - hold) ?? Infinity) > MAX_SPEED_KMH)) holds.push(name);
  }
  const legCount = nodes.length - 1;
  return [
    check('Node chronology', chronology, `${nodes.length} nodes in chronological order`),
    check('Elapsed transit', transit, `${legCount} legs match their recorded transit to the second`),
    check('Elapsed leg speeds', speed, `${legCount} legs at or below ${MAX_SPEED_KMH} km/h`),
    check('Delivery leg distance', distance, `Every delivery-to-delivery leg is at or below ${MAX_DELIVERY_KM} km`),
    check('Explicit schedule holds', holds, 'Recorded holds fit their legs and leave time for flight within the speed limit'),
  ];
}

function windowChecks(deliveries: LegacyRouteNode[]): AuditCheck {
  const failures = deliveries.filter(({ schedule, location }) => {
    if (!location.timezone || !schedule.arrival_utc) return true;
    const instant = Date.parse(schedule.arrival_utc);
    try {
      const offsetMinutes = ianaOffsetMinutesAt({ timezone: location.timezone, instant });
      const { hour, minute } = localClock({ iso: schedule.arrival_utc, timezoneOrOffset: offsetMinutes });
      const clock = [hour, minute].map((value) => String(value).padStart(2, '0')).join(':');
      return clock !== schedule.local_arrival_time ||
        localWindowStatus({ instant, offsetMinutes }) !== schedule.time_window_status;
    } catch {
      return true;
    }
  });
  return check('Local arrival labels', failures.map((node) => node.location.name),
    `${deliveries.length} local times and window labels match their IANA timezones`);
}

function separationChecks(deliveries: LegacyRouteNode[]): AuditCheck[] {
  const ids = new Set<string>();
  const candidates = new Set<string>();
  const duplicates: string[] = [];
  const conflicts: string[] = [];
  let exceptions = 0;
  for (const [index, node] of deliveries.entries()) {
    if (ids.has(node.id) || !node.candidate_id || candidates.has(node.candidate_id)) duplicates.push(node.location.name);
    ids.add(node.id);
    if (node.candidate_id) candidates.add(node.candidate_id);
    for (const prior of deliveries.slice(0, index)) {
      const km = haversineKm(prior.location, node.location);
      if (km >= MIN_SEPARATION_KM) continue;
      if (isSpacingException(prior, node, km)) exceptions++;
      else conflicts.push(`${prior.location.name} / ${node.location.name} (${km.toFixed(1)} km)`);
    }
  }
  return [
    check('Unique stop identifiers', duplicates, `${deliveries.length} unique stop and candidate IDs`),
    check('Stop pair separation', conflicts, `All delivery pairs checked at ${MIN_SEPARATION_KM} km, with ${exceptions} recorded exceptions`),
  ];
}

function isSpacingException(first: LegacyRouteNode, second: LegacyRouteNode, distance: number): boolean {
  if (distance === 0 || first.location.country_code === second.location.country_code) return false;
  return [first, second].some((node) => node.transit_to_here?.route_reason?.split('; ').includes(SPACING_EXCEPTION));
}

function presentsCheck(deliveries: LegacyRouteNode[]): AuditCheck {
  const failures: string[] = [];
  let total = 0;
  for (const node of deliveries) {
    const { presents, presents_delivered_at_stop: mirrored } = node.stop_experience;
    if (typeof presents !== 'number' || !Number.isSafeInteger(presents) || presents < 0 || presents !== mirrored) {
      failures.push(node.location.name);
    } else total += presents;
  }
  if (total !== PRESENTS_TOTAL) failures.push(`Expected ${PRESENTS_TOTAL} presents, found ${total}`);
  return check('Present allocations', failures, `${total.toLocaleString('en-US')} presents across ${deliveries.length} deliveries`);
}

export function verifyRouteSnapshot(document: unknown): AuditCheck[] {
  const parsed = LegacyRouteFixtureSchema.safeParse(document);
  if (!parsed.success) return [check('Route document schema', [parsed.error.message], '')];
  const nodes = parsed.data.route_nodes;
  const deliveries = nodes.filter((node) => node.type === 'DELIVERY');
  return [
    ...flightChecks(nodes),
    windowChecks(deliveries),
    ...separationChecks(deliveries),
    presentsCheck(deliveries),
  ];
}
