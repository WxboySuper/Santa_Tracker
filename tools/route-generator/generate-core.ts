import { readFile } from 'node:fs/promises';
import { generateRoute, DEFAULT_GENERATOR_LIMITS, type Candidate, type GeneratedRoute, type GeneratorConfig } from '../../packages/route-engine/src/generate/generator';
import type { RouteOverrides } from '../../packages/route-engine/src/generate/overrides';
import { formatUtcOffset } from '../../packages/route-engine/src/generate/regions';

export type TimezoneTables = {
  tzdbVersion: string;
  zonesByCountry: Record<string, string[]>;
  zonePointsByCountry: Record<string, { timezone: string; lat: number; lng: number }[]>;
  utcOffsetsByTimezone: Record<string, number>;
  countryNames: Record<string, string>;
  countryBoundsByCode: Record<string, { minLat: number; maxLat: number; minLng: number; maxLng: number }>;
};

export type GeneratorInputs = {
  config: GeneratorConfig;
  pool: Candidate[];
  overrides: RouteOverrides;
  tables: TimezoneTables;
  countryNames: Record<string, string>;
};

async function readJson<T>(url: URL): Promise<T> {
  return JSON.parse(await readFile(url, 'utf8')) as T;
}

async function readOptionalJson<T>(url: URL, fallback: T): Promise<T> {
  try {
    return await readJson<T>(url);
  } catch (error) {
    return fallbackForMissingFile(error, fallback);
  }
}

function fallbackForMissingFile<T>(error: unknown, fallback: T): T {
  if (isMissingFileError(error)) return fallback;
  throw error;
}

function isMissingFileError(error: unknown): boolean {
  if (typeof error !== 'object') return false;
  if (error === null) return false;
  if (!hasErrorCode(error)) return false;
  return error.code === 'ENOENT';
}

function hasErrorCode(error: object): error is { code: unknown } {
  return 'code' in error;
}

function mergeOverrideFiles(base: RouteOverrides, extra: RouteOverrides): RouteOverrides {
  return {
    lock: [...new Set([...(base.lock ?? []), ...(extra.lock ?? [])])],
    veto: [...new Set([...(base.veto ?? []), ...(extra.veto ?? [])])],
    swap: { ...base.swap, ...extra.swap },
    timezone: { ...base.timezone, ...extra.timezone },
    utcOffsetMinutes: { ...base.utcOffsetMinutes, ...extra.utcOffsetMinutes },
    rename: { ...base.rename, ...extra.rename },
  };
}

function keepSweepOverrides(overrides: RouteOverrides): RouteOverrides {
  // The committed route-2026 override snapshot still contains reviewed-route
  // locks and swaps. Those pins belong to the superseded fixed sequence.
  return {
    veto: overrides.veto,
    timezone: overrides.timezone,
    utcOffsetMinutes: overrides.utcOffsetMinutes,
    rename: overrides.rename,
  };
}

export async function loadGeneratorInputs(options: { seed?: number; overrides?: RouteOverrides } = {}): Promise<GeneratorInputs> {
  const [routeConfig, places, curated, draftOverrides, localOverrides, tables, countryNames, countryBounds] = await Promise.all([
    readJson<Partial<GeneratorConfig>>(new URL('./config.json', import.meta.url)),
    readJson<Candidate[]>(new URL('./data/places.json', import.meta.url)),
    readJson<Candidate[]>(new URL('./data/curated.json', import.meta.url)),
    readJson<RouteOverrides>(new URL('./data/route-2026-overrides.json', import.meta.url)),
    readOptionalJson<RouteOverrides>(new URL('./overrides.json', import.meta.url), {}),
    readJson<TimezoneTables>(new URL('./data/country-zones.json', import.meta.url)),
    readJson<Record<string, string>>(new URL('./data/country-names.json', import.meta.url)),
    readJson<{ boundsByCountry: TimezoneTables['countryBoundsByCode'] }>(new URL('./data/country-bounds.json', import.meta.url)),
  ]);
  const config = {
    ...DEFAULT_GENERATOR_LIMITS,
    ...routeConfig,
    seed: options.seed ?? DEFAULT_GENERATOR_LIMITS.seed,
  } as GeneratorConfig;
  const pool = [
    ...places.map((place) => ({ ...place, category: 'populated' })),
    ...curated,
  ];
  return {
    config,
    pool,
    overrides: mergeOverrideFiles(mergeOverrideFiles(keepSweepOverrides(draftOverrides), localOverrides), options.overrides ?? {}),
    tables: { ...tables, countryNames, countryBoundsByCode: countryBounds.boundsByCountry },
    countryNames,
  };
}

export function generateDraft(inputs: GeneratorInputs): GeneratedRoute {
  return generateRoute(inputs.pool, inputs.config, inputs.overrides, inputs.tables);
}

export function serializeDraft(generated: GeneratedRoute): string {
  return `${JSON.stringify(generated.document, null, 2)}\n`;
}

export function renderMap(document: { route_nodes: Record<string, unknown>[] }, template: string, countryNames: Record<string, string>): string {
  let previousLongitude = 0;
  let unwrappedLongitude = 0;
  const nodes = document.route_nodes.map((raw, index) => {
    const node = raw as {
      id: string; type: string; comment?: string;
      location: { name: string; country_code?: string; timezone?: string; lat: number; lng: number };
      schedule: { arrival_utc: string | null; departure_utc: string; local_arrival_time?: string | null };
    };
    const longitude = node.location.lng;
    const delta = ((longitude - previousLongitude + 540) % 360) - 180;
    unwrappedLongitude = index === 0 ? longitude : unwrappedLongitude + delta;
    previousLongitude = longitude;
    return {
      id: node.id,
      type: node.type,
      name: node.location.name,
      region: countryNames[node.location.country_code ?? ''] ?? node.location.country_code ?? 'Arctic',
      cat: node.comment ?? node.type.toLowerCase(),
      lat: node.location.lat,
      lng: node.location.lng,
      arr: node.schedule.arrival_utc,
      dep: node.schedule.departure_utc,
      local: node.schedule.local_arrival_time ?? null,
      tz: node.location.timezone ?? '',
      ulng: unwrappedLongitude,
    };
  });
  const escaped = JSON.stringify(nodes).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026');
  if (!template.includes('__ROUTE_MAP_NODES__') || !template.includes('__DELIVERY_COUNT__') || !template.includes('__LAST_NODE_INDEX__')) {
    throw new Error('The route map template is missing required generated-data placeholders.');
  }
  const deliveryCount = document.route_nodes.filter((node) => node.type === 'DELIVERY').length;
  return template.replace('__ROUTE_MAP_NODES__', escaped)
    .replaceAll('__DELIVERY_COUNT__', String(deliveryCount))
    .replaceAll('__LAST_NODE_INDEX__', String(nodes.length - 1));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}

function linkCell(url: string | undefined): string {
  if (!url) return 'No source link';
  return `<a href="${escapeHtml(url)}" rel="noreferrer">Source</a>`;
}

function table(title: string, headers: string[], rows: string[]): string {
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('');
  return `<section><h2>${escapeHtml(title)}</h2><table><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></section>`;
}

export function renderReview(generated: GeneratedRoute, inputs: GeneratorInputs): string {
  const { config, countryNames } = inputs;
  const deliveryNodes = generated.document.route_nodes.slice(1, -1) as {
    id: string;
    type: string;
    location: { name: string; country_code: string; admin1_code?: string; lat: number; lng: number; timezone_offset: number };
    schedule: { arrival_utc: string; departure_utc: string; local_arrival_time: string };
    transit_to_here?: { distance_km?: number | null; speed_kmh?: number | null; eastward_reason?: string; route_reason?: string } | null;
    stop_experience?: { stop_tier?: string; duration_seconds?: number };
    comment: string;
  }[];
  const stopRows = generated.locations.map((place, index) => {
    const node = deliveryNodes[index];
    const country = countryNames[place.country] ?? place.country;
    return `<tr data-stop-id="${escapeHtml(node?.id ?? '')}"><td>${index + 1}</td><td>${escapeHtml(node?.location.name ?? place.name)}</td><td>${escapeHtml(country)}</td><td>${escapeHtml(node?.location.admin1_code ?? '')}</td><td>${escapeHtml(node?.schedule.arrival_utc ?? '')}</td><td>${escapeHtml(node?.schedule.local_arrival_time ?? '')}</td><td>${escapeHtml(place.timezone)}</td><td>${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}</td><td>${escapeHtml(place.category)}</td><td>${escapeHtml(node?.stop_experience?.stop_tier ?? '')}</td><td>${node?.stop_experience?.duration_seconds ?? ''}</td><td>${node?.transit_to_here?.distance_km ?? ''}</td><td>${node?.transit_to_here?.speed_kmh ?? ''}</td><td>${escapeHtml(node?.transit_to_here?.eastward_reason ?? '')}</td><td>${linkCell(place.source)}</td></tr>`;
  });
  const transitNodes = generated.document.route_nodes.slice(1) as {
    transit_to_here?: { distance_km?: number | null; speed_kmh?: number | null; eastward_reason?: string; route_reason?: string; duration_seconds?: number; hold_seconds?: number } | null;
  }[];
  const legRows = generated.report.legs.map((leg, index) => {
    const transit = transitNodes[index]?.transit_to_here;
    return `<tr><td>${index + 1}</td><td>${escapeHtml(leg.kind)}</td><td>${escapeHtml(leg.from)}</td><td>${escapeHtml(leg.to)}</td><td>${transit?.distance_km ?? ''}</td><td>${transit?.duration_seconds ?? ''}</td><td>${transit?.hold_seconds ?? 0}</td><td>${transit?.speed_kmh ?? ''}</td><td>${escapeHtml(transit?.eastward_reason ?? '')}</td><td>${escapeHtml(transit?.route_reason ?? '')}</td></tr>`;
  });
  const categoryRows = Object.entries(generated.report.mix).map(([category, count]) => `<tr><td>${escapeHtml(category)}</td><td>${count}</td></tr>`);
  const tierRows = Object.entries(generated.report.stopTiers).map(([tier, count]) => `<tr><td>${escapeHtml(tier)}</td><td>${count}</td></tr>`);
  const continentRows = Object.entries(generated.report.continentBalance).sort(([a], [b]) => a.localeCompare(b)).map(([name, count]) => `<tr><td>${escapeHtml(name)}</td><td>${count}</td></tr>`);
  const subregionRows = Object.entries(generated.report.subregionBalance).sort(([a], [b]) => a.localeCompare(b)).map(([name, count]) => `<tr><td>${escapeHtml(name)}</td><td>${count}</td></tr>`);
  const offsets = [...new Set([...Object.keys(generated.report.offsetPopulationShare), ...Object.keys(generated.report.offsetBalance)])].sort((a, b) => a.localeCompare(b));
  const offsetRows = offsets.map((offset) => `<tr><td>${escapeHtml(offset)}</td><td>${generated.report.offsetBalance[offset] ?? 0}</td><td>${((generated.report.offsetPopulationShare[offset] ?? 0) * 100).toFixed(1)}%</td><td>${((generated.report.offsetLandCoverageShare[offset] ?? 0) * 100).toFixed(1)}%</td></tr>`);
  const hourRows = generated.report.hourly.map((entry) => `<tr><td>${entry.hour}</td><td>${entry.count}</td></tr>`);
  const warningRows = generated.report.issues.length
    ? generated.report.issues.map((issue) => `<li>${escapeHtml(issue)}</li>`)
    : ['<li>No generator warnings.</li>'];
  const ownerDecisionRows = [
    ['Ordering', 'Seed priority metros, every sovereign state, and each required US, Canadian, and Australian admin-1 unit before regional optimization.'],
    ['Selection', 'Protect core metro and coverage stops. Optional stops must keep every adjacent delivery leg at or below 2,500 km; territories remain optional.'],
    ['Arrival window', 'Keep all stops inside 22:30-05:30 local and at least 97% inside 23:00-05:00 local.'],
    ['Distribution', 'Weight optional stops by population and candidate importance; cap each country at 12% and US plus Canada at 20%.'],
    ['Pacing', 'Plan hops under 400 km at 5,000 km/h and use up to 25,000 km/h for longer legs. Transit includes any hold at the origin before flight. The legs table lists hold seconds separately.'],
    ['Separation', 'Keep selected stops at least 20 km apart.'],
    ['Dwell', 'Major 30 s, city 20 s, town 5 s, hop 3 s.'],
    ['Route budget', `Insert optional stops at the lowest marginal route cost while the 28-hour return budget holds; target ${config.targetStopCount ?? 700} deliveries. The regional pass can add a Puerto Rico stop when it fits the schedule and distance limits.`],
  ].map(([decision, applied]) => `<tr><td>${escapeHtml(decision ?? '')}</td><td>${escapeHtml(applied ?? '')}</td></tr>`);
  const tierSummary = Object.entries(generated.report.stopTiers).map(([tier, count]) => `${tier} ${count}`).join(', ');
  const coverage = (generated.report.populationCoverageWithin500Km * 100).toLocaleString('en-US', { maximumFractionDigits: 1 });
  const shortLegShare = (generated.report.shareDeliveryLegsUnder300Km * 100).toLocaleString('en-US', { maximumFractionDigits: 1 });
  const metroCovered = (config.priorityMetroIds ?? []).filter((id) => generated.locations.some((place) => place.id === id)).length;
  const summary = `${generated.report.count} delivery stops from ${generated.report.candidateCount.toLocaleString('en-US')} candidate rows; sovereign coverage ${generated.report.sovereignStatesCovered}/${generated.report.sovereignStatesExpected}; priority metros ${metroCovered}/${config.priorityMetroIds?.length ?? 0}; territories visited ${generated.report.territoriesVisited.length}, skipped ${generated.report.territoriesSkipped.length} (${generated.report.unselectedCandidateCount.toLocaleString('en-US')} candidate rows not selected; ${generated.report.invalidCandidateIds.length} invalid rows skipped and reported). Stop tiers: ${tierSummary}. Local arrivals run from ${generated.report.localArrivalMin} to ${generated.report.localArrivalMax}; ${shortLegShare}% of delivery legs are under 300 km. ${coverage}% of the population estimate in the candidate snapshot is within 500 km of a stop. Last delivery departs ${escapeHtml(generated.report.lastDepartureUtc)}; North Pole return ${escapeHtml(generated.report.routeEndUtc)}.`;
  const localRows = Object.entries(generated.report.localArrivalHistogram).map(([hour, count]) => `<tr><td>${escapeHtml(hour)}</td><td>${count}</td></tr>`);
  const uncoveredCountryRows = generated.report.uncoveredCountryReasons.map((item) => `<tr><td>${escapeHtml(item.code)}</td><td>${item.candidateCount}</td><td>${escapeHtml(item.reason)}</td></tr>`);
  const admin1Rows = Object.entries(generated.report.admin1Coverage).map(([country, coverage]) => `<tr><td>${escapeHtml(country)}</td><td>${coverage.covered}/${coverage.required}</td><td>${escapeHtml(coverage.missingCodes.join(', ') || 'None')}</td></tr>`);
  const territoryRows = [
    ...generated.report.territoriesVisited.map((code) => `<tr><td>${escapeHtml(countryNames[code] ?? code)}</td><td>${escapeHtml(code)}</td><td>Visited</td></tr>`),
    ...generated.report.territoriesSkipped.map((code) => `<tr><td>${escapeHtml(countryNames[code] ?? code)}</td><td>${escapeHtml(code)}</td><td>Skipped</td></tr>`),
  ];
  const eastwardRows = generated.report.eastwardLegs.map((leg) => `<tr><td>${escapeHtml(leg.from)}</td><td>${escapeHtml(leg.to)}</td><td>${leg.eastwardDegrees.toFixed(1)}</td><td>${escapeHtml(leg.eastwardReason ?? '')}</td></tr>`);
  const detourRows = generated.report.detours.map((item) => `<tr><td>${escapeHtml(item.from)}</td><td>${escapeHtml(item.via)}</td><td>${escapeHtml(item.to)}</td><td>${item.ratio.toFixed(2)}</td></tr>`);
  const longestRows = generated.report.longestLegs.map((leg) => `<tr><td>${escapeHtml(leg.kind)}</td><td>${escapeHtml(leg.from)}</td><td>${escapeHtml(leg.to)}</td><td>${Math.round(leg.km)}</td><td>${Math.round(leg.kmh)}</td><td>${escapeHtml(leg.eastwardReason ?? '')}</td><td>${escapeHtml(leg.routeReason ?? '')}</td></tr>`);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>2026 Santa route draft review</title><style>body{font:15px/1.5 system-ui,sans-serif;margin:2rem;color:#17212b}h1,h2{color:#123b52}table{border-collapse:collapse;margin:1rem 0 2rem;width:100%;white-space:nowrap}th,td{border:1px solid #ccd5dc;padding:.4rem .55rem;text-align:left}th{background:#e7f0f4;cursor:pointer}section{overflow:auto}.summary{max-width:75rem}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(20rem,1fr));gap:1rem}#filter{padding:.6rem;width:min(28rem,90%)}a{color:#075985}</style></head><body><h1>2026 Santa route draft</h1><p class="summary">Seed ${config.seed}. Generated offline from committed snapshots. ${summary}</p><div class="grid">${table('Stop tiers',['Tier','Stops'],tierRows)}${table('Category tie-break mix',['Category','Stops'],categoryRows)}${table('Stops by continent',['Continent','Stops'],continentRows)}${table('Stops by subregion',['Subregion','Stops'],subregionRows)}${table('Stops by UTC offset',['UTC offset','Stops','Candidate population share','Candidate land-grid share'],offsetRows)}${table('Local arrival histogram',['Local hour','Stops'],localRows)}${table('Stops by UTC flight hour',['Hours after takeoff','Stops'],hourRows)}</div>${table('Owner decisions',['Decision','Applied'],ownerDecisionRows)}<h2>Coverage gaps</h2><p>${escapeHtml(generated.report.subnationalCoverageNote)}</p>${table('Required admin-1 coverage',['Country','Covered / required','Uncovered codes'],admin1Rows)}${table('Sovereign states not reached',['Country code','Candidate rows','Reason'],uncoveredCountryRows.length ? uncoveredCountryRows : ['<tr><td colspan="3">None</td></tr>'])}${table('Optional territories',['Territory','Code','Route status'],territoryRows.length ? territoryRows : ['<tr><td colspan="3">No territory candidates in the snapshot</td></tr>'])}<h2>Warnings</h2><ul>${warningRows.join('')}</ul><h2>Eastward legs</h2>${table('Every eastward leg and its reason',['From','To','Degrees','Reason'],eastwardRows.length ? eastwardRows : ['<tr><td colspan="4">None</td></tr>'])}<h2>Detours over 2.5x</h2>${table('Detour checks',['From','Via','To','Ratio'],detourRows.length ? detourRows : ['<tr><td colspan="4">None</td></tr>'])}${table('20 longest legs',['Type','From','To','Distance km','Speed km/h','Eastward reason','Route reason'],longestRows)}<h2>Stops</h2><input id="filter" placeholder="Filter by stop, country, timezone, or source"><section><table id="stops"><thead><tr>${['Order','Name','Country','Admin-1','UTC arrival','Local arrival','Timezone','Lat, lon','Category','Tier','Dwell seconds','Leg km','Leg km/h','Eastward reason','Source'].map((name) => `<th>${escapeHtml(name)}</th>`).join('')}</tr></thead><tbody>${stopRows.join('')}</tbody></table></section>${table('Every leg, including launch and return',['#','Type','From','To','Distance km','Transit seconds','Hold seconds','Speed km/h','Eastward reason','Route reason'],legRows)}<script>document.querySelectorAll('table').forEach(table=>table.querySelectorAll('th').forEach((th,index)=>th.addEventListener('click',()=>{const body=table.tBodies[0];const rows=[...body.rows];rows.sort((a,b)=>a.cells[index].textContent.localeCompare(b.cells[index].textContent,undefined,{numeric:true}));rows.forEach(row=>body.append(row))})));document.querySelector('#filter').addEventListener('input',event=>document.querySelectorAll('#stops tbody tr').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(event.target.value.toLowerCase())))</script></body></html>`;
  return html;
}

export function formatOffset(offsetMinutes: number): string {
  return formatUtcOffset(offsetMinutes);
}
