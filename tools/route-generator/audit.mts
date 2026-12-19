import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RouteSchema } from '@santa-tracker/contracts';
import { validateRoute } from '../../packages/route-engine/src/validate';
import { auditRouteDocument, type AuditCheck } from '../../packages/route-engine/src/generate/audit';
import type { Candidate } from '../../packages/route-engine/src/generate/types';
import { generateDraft, loadGeneratorInputs } from './generate-core';
import { loadRouteNodesRaw, validateLocations } from '../../apps/web/src/lib/locations';
import { routeNodesToContractRoute } from '../../apps/web/src/lib/route-bridge';
import { validRouteNodes } from '../../apps/web/src/lib/tracker-route-validation';
import { verifyRouteSnapshot } from '../../packages/route-engine/src/generate/verify-snapshot';
import { verifyRouteArtifacts } from './verify-artifacts';

const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
if (resolve(process.cwd()) !== root) throw new Error(`Run pnpm route:audit from the repository root: ${root}`);

const directory = resolve(root, 'docs/planning/route-2026-draft');
const routePath = resolve(directory, 'route.json');
const reviewPath = resolve(directory, 'review.html');
const inputs = await loadGeneratorInputs({ seed: 2026 });
const generated = generateDraft(inputs);
const checks: AuditCheck[] = [];
let informationalReports: { name: string; detail: string }[] = [];
const add = (name: string, pass: boolean, detail: string): void => { checks.push({ name, pass, detail }); };
let committedRouteText = '';
let committedReviewText = '';
let document: unknown;

try {
  committedRouteText = await readFile(routePath, 'utf8');
  document = JSON.parse(committedRouteText) as unknown;
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  add('Committed draft file', false, message);
}
try {
  committedReviewText = await readFile(reviewPath, 'utf8');
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  add('Review page', false, message);
}
if (document !== undefined) {
  const mechanical = auditRouteDocument(document, {
    config: inputs.config,
    pool: inputs.pool,
    selected: routeCandidates(document, inputs.pool, generated.locations),
    zonesByCountry: inputs.tables.zonesByCountry,
    utcOffsetsByTimezone: inputs.tables.utcOffsetsByTimezone,
    countryBoundsByCode: inputs.tables.countryBoundsByCode,
    report: generated.report,
    vetoIds: [...inputs.overrides.veto ?? []],
    worldPlaces: JSON.parse(await readFile(resolve(root, 'tools/route-generator/data/places.json'), 'utf8')) as Candidate[],
  });
  checks.push(...mechanical.checks, ...verifyRouteSnapshot(document));
  checks.push(...await verifyRouteArtifacts(directory, document, inputs.countryNames));
  informationalReports = mechanical.reports;

  const rawNodes = await loadRouteNodesRaw(JSON.stringify(document));
  const filteredNodes = validRouteNodes(isObject(document) && Array.isArray(document.route_nodes) ? document.route_nodes : null);
  const deliveryNodes = rawNodes.filter((node) => node.type === 'DELIVERY');
  const locationValidation = validateLocations(deliveryNodes);
  const converted = routeNodesToContractRoute(rawNodes);
  add('App route loader', rawNodes.length === filteredNodes.length,
    `loadRouteNodesRaw returned ${rawNodes.length}; validRouteNodes retained ${filteredNodes.length}.`);
  add('App location validator', locationValidation.valid,
    locationValidation.valid ? `${locationValidation.total_locations} delivery nodes pass location validation.` : locationValidation.errors.slice(0, 4).join('; '));
  const routeParse = RouteSchema.safeParse(converted.route);
  add('App contract route schema', routeParse.success,
    routeParse.success ? `${converted.route.stops.length} timed stops pass RouteSchema.` : 'The app route bridge output fails RouteSchema.');
  const engineValidation = validateRoute(converted.route);
  add('Route engine validator', engineValidation.ok,
    engineValidation.ok ? 'Converted contract route passes chronology and schema validation.' : engineValidation.issues.map((issue) => issue.message).join('; '));
}

const requiredReviewFields = [
  'Order', 'Name', 'Country', 'UTC arrival', 'Local arrival', 'Timezone', 'Lat, lon', 'Category', 'Source',
  'Owner decisions', 'Stops', 'UTC offset', 'Every leg, including launch and return',
];
const missingReviewFields = requiredReviewFields.filter((field) => !committedReviewText.includes(field));
add('Review page contents', committedReviewText.length > 0 && missingReviewFields.length === 0,
  missingReviewFields.length ? `missing ${missingReviewFields.join(', ')}.` : 'Per-stop fields, all legs, and owner decisions are present.');

let publishedRouteText = '';
try {
  publishedRouteText = await readFile(resolve(root, 'apps/web/data/santa_route.json'), 'utf8');
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  add('Published route file', false, message);
}
const routeMatches = committedRouteText === publishedRouteText;
const routeDeliveryIds = isObject(document) && Array.isArray(document.route_nodes)
  ? document.route_nodes.filter((node) => isObject(node) && node.type === 'DELIVERY').map((node) => String(node.id)) : [];
const reviewIds = [...committedReviewText.matchAll(/<tr data-stop-id="([^"]+)">/g)].map((row) => row[1]);
const reviewMatches = routeDeliveryIds.length === reviewIds.length && routeDeliveryIds.every((id, index) => id === reviewIds[index]);
add('Pinned route and artifact consistency', routeMatches && reviewMatches,
  `published route ${routeMatches ? 'matches' : 'differs'}; review order ${reviewMatches ? 'matches' : 'differs'}; sha256 ${hashText(committedRouteText)}.`);

const nameWidth = Math.max(...checks.map((check) => check.name.length), 'Check'.length);
console.log(`| ${'Check'.padEnd(nameWidth)} | Result | Detail |`);
console.log(`|-${'-'.repeat(nameWidth)}-|--------|--------|`);
for (const check of checks) console.log(`| ${check.name.padEnd(nameWidth)} | ${check.pass ? 'PASS' : 'FAIL'}   | ${check.detail.replaceAll('|', '\\|')} |`);
if (informationalReports.length) {
  console.log('\nInformational report');
  for (const report of informationalReports) console.log(`- ${report.name}: ${report.detail}`);
}
console.log(`\n${checks.filter((check) => check.pass).length}/${checks.length} checks passed.`);
if (checks.some((check) => !check.pass)) process.exitCode = 1;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hashText(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function routeCandidates(document: unknown, pool: Candidate[], generatedSelection: Candidate[]): Candidate[] {
  if (!isObject(document) || !Array.isArray(document.route_nodes)) return [];
  const byId = new Map(pool.map((candidate) => [candidate.id, candidate]));
  const generatedById = new Map(generatedSelection.map((candidate) => [candidate.id, candidate]));
  const approvedCountryCorrections: Record<string, string> = {
    Dzaoudzi: 'YT', 'St.-Denis': 'RE', 'St.-Benoit': 'RE', 'Fort-de-France': 'MQ',
    'Basse-Terre': 'GP', 'Pointe-à-Pitre': 'GP',
  };
  return document.route_nodes.flatMap((node): Candidate[] => {
    if (!isObject(node) || node.type !== 'DELIVERY' || !isObject(node.location)) return [];
    const transit = isObject(node.transit_to_here) ? node.transit_to_here : {};
    const id = typeof node.candidate_id === 'string' ? node.candidate_id : '';
    const candidate = generatedById.get(id) ?? byId.get(id);
    if (!candidate) return [];
    return [{
      ...candidate,
      name: String(node.location.name),
      country: approvedCountryCorrections[String(node.location.name)] === node.location.country_code
        ? approvedCountryCorrections[String(node.location.name)]!
        : candidate.country,
      timezone: candidate.timezone,
      utcOffsetMinutes: Number.isFinite(Number(node.location.timezone_offset))
        ? Math.round(Number(node.location.timezone_offset) * 60)
        : candidate.utcOffsetMinutes,
      lat: Number(node.location.lat),
      lng: Number(node.location.lng),
      category: String(node.comment ?? candidate.category),
      mandatoryCoverageStop: node.mandatory_coverage === true,
      mandatoryCoverageReason: typeof node.mandatory_coverage_reason === 'string' ? node.mandatory_coverage_reason : undefined,
      mandatoryCoverageSpacingException: String(transit.route_reason ?? '').includes('mandatory-country-coverage-spacing-exception'),
    }];
  });
}
