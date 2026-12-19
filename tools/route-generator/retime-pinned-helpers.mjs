import { access, copyFile, rename, unlink } from 'node:fs/promises';

export function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export const APPROVED_COUNTRY_BY_CANDIDATE_ID = Object.freeze({
  'ne-1159146067': 'YT', 'ne-1159150179': 'RE', 'ne-1159143187': 'RE',
  'ne-1159140257': 'MQ', 'ne-1159143181': 'GP', 'ne-1159143177': 'GP',
});

export function safeOffsetMinutes(value, fallback) {
  if (typeof value !== 'number' && typeof value !== 'string') return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.round(numeric * 60) : fallback;
}

export function reviewRowsMatchRoute(nodes, html, countryNames = {}) {
  const rows = [...html.matchAll(/<tr data-stop-id="([^"]+)">([\s\S]*?)<\/tr>/g)];
  const deliveries = nodes.filter((node) => node?.type === 'DELIVERY');
  if (rows.length !== deliveries.length) return false;
  return deliveries.every((node, index) => {
    const [, id, body] = rows[index];
    const cells = [...body.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((cell) => cell[1]);
    const location = node.location ?? {};
    const schedule = node.schedule ?? {};
    const experience = node.stop_experience ?? {};
    const transit = node.transit_to_here ?? {};
    const values = new Map([
      [0, String(index + 1)], [1, String(location.name ?? '')], [2, String(location.region ?? countryNames[location.country_code] ?? location.country_code ?? '')],
      [3, String(location.admin1_code ?? '')], [4, String(schedule.arrival_utc ?? '')], [5, String(schedule.local_arrival_time ?? '')],
      [6, String(location.timezone ?? '')], [7, `${Number(location.lat).toFixed(5)}, ${Number(location.lng).toFixed(5)}`],
      [8, String(node.comment ?? '')], [9, String(experience.stop_tier ?? '')], [10, String(experience.duration_seconds ?? '')],
      [11, String(transit.distance_km ?? '')], [12, String(transit.speed_kmh ?? '')], [13, String(transit.eastward_reason ?? '')],
    ]);
    return htmlValueMatches(id, node.id) && cells.length === 15 && [...values].every(([cellIndex, value]) => htmlValueMatches(cells[cellIndex], value)) &&
      sourceCellMatches(cells[14], node.notes);
  });
}

export function transitEastwardReason(kind, isEastward, reason) {
  if (kind === 'return') return isEastward ? 'return' : undefined;
  return isEastward ? reason : undefined;
}

export function validatePinnedSchedule(nodes, maxSpeedKmh, latestReturnUtc, maxP90SpeedKmh = maxSpeedKmh) {
  const speeds = nodes.filter((node) => node?.type !== 'START')
    .map((node) => Number(node?.transit_to_here?.speed_kmh)).filter(Number.isFinite).sort((a, b) => a - b);
  return [...speedLimitErrors(speeds, maxSpeedKmh, maxP90SpeedKmh), ...returnDeadlineErrors(nodes.at(-1), latestReturnUtc)];
}

function speedLimitErrors(speeds, maxSpeedKmh, maxP90SpeedKmh) {
  if (!Number.isFinite(maxSpeedKmh) || !Number.isFinite(maxP90SpeedKmh)) {
    throw new Error('Pinned speed limits must be finite numbers');
  }
  const maximum = Math.max(0, ...speeds);
  const p90 = speeds[Math.ceil(speeds.length * 0.9) - 1] ?? 0;
  return [
    ...(maximum > maxSpeedKmh ? [`maximum leg speed exceeds ${maxSpeedKmh} km/h`] : []),
    ...(p90 > maxP90SpeedKmh ? [`p90 leg speed exceeds ${maxP90SpeedKmh} km/h`] : []),
  ];
}

function returnDeadlineErrors(end, latestReturnUtc) {
  const arrival = Date.parse(String(end?.schedule?.arrival_utc ?? ''));
  return !Number.isFinite(arrival) || arrival > Date.parse(latestReturnUtc)
    ? [`return arrives after ${latestReturnUtc}`] : [];
}

export async function publishAfterArtifacts(writeArtifacts, publish) {
  await writeArtifacts();
  await publish();
}

export async function publishStagedFiles(outputs, fsApi = { access, copyFile, rename, unlink }) {
  const backups = [];
  const published = [];
  const failedRollbacks = new Set();
  try {
    for (const [source] of outputs) await fsApi.access(source);
    for (const [index, [, target]] of outputs.entries()) {
      const backup = `${target}.retime-backup-${process.pid}-${index}`;
      await fsApi.copyFile(target, backup);
      backups.push([backup, target]);
    }
    for (const [source, target] of outputs) {
      await fsApi.rename(source, target);
      published.push(target);
    }
  } catch (error) {
    for (const [backup, target] of [...backups].reverse()) {
      if (!published.includes(target)) continue;
      try {
        await fsApi.rename(backup, target);
      } catch {
        // Preserve the original publication error; backups remain for manual recovery.
        failedRollbacks.add(backup);
      }
    }
    throw error;
  } finally {
    for (const [backup] of backups) {
      if (failedRollbacks.has(backup)) continue;
      try { await fsApi.unlink(backup); } catch { /* A rollback may have consumed it. */ }
    }
  }
}

export function arrivalAfterTravel(departure, travelDuration, windowStart) {
  return Math.max(departure + travelDuration, windowStart ?? Number.NEGATIVE_INFINITY);
}

export function retimedStopDuration(originalDuration, fallbackDuration) {
  return Number.isFinite(originalDuration) && originalDuration >= 0 ? originalDuration : fallbackDuration;
}

export function presentAllocationValue(value) {
  return value === null || (typeof value === 'number' && Number.isFinite(value)) ? value : undefined;
}

export function pinnedCoverageFields(place) {
  return {
    mandatory_coverage: Boolean(place.mandatoryCoverageStop),
    ...(place.mandatoryCoverageReason ? { mandatory_coverage_reason: place.mandatoryCoverageReason } : {}),
  };
}

export async function cleanupStagingDirectory(directory, publicationSucceeded, remove) {
  if (publicationSucceeded) await remove(directory, { recursive: true, force: true });
}

export function routeShapeIsSupported(nodes) {
  return nodes.length >= 2 && nodes[0]?.type === 'START' && nodes.at(-1)?.type === 'END' &&
    nodes.slice(1, -1).every((node) => node?.type === 'DELIVERY');
}

export function positiveTransitSeconds(elapsedMs, destinationName) {
  const seconds = Math.ceil(elapsedMs / 1_000);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`Non-positive transit time into ${destinationName}`);
  return seconds;
}

function sourceCellMatches(actual, source) {
  const value = String(source ?? '');
  return htmlValueMatches(actual, value) || actual === `<a href="${escapeHtml(value)}" rel="noreferrer">Source</a>`;
}

export function reviewLegRowsMatchRoute(nodes, html) {
  const rows = reviewLegRows(html);
  const destinations = nodes.slice(1);
  return rows !== null && rows.length === destinations.length && destinations.every((node, index) =>
    cellsMatch(reviewRowCells(rows[index][1]), expectedLegCells(nodes[index], node, index)));
}

function reviewLegRows(html) {
  const section = html.match(/<h2>Every leg, including launch and return<\/h2>[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/);
  return section ? [...section[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)] : null;
}

function reviewRowCells(rowBody) {
  return [...rowBody.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((cell) => cell[1]);
}

function expectedLegCells(from, to, index) {
  const transit = to?.transit_to_here ?? {};
  const text = [
    String(index + 1), to?.type === 'END' ? 'return' : 'delivery', String(from?.location?.name ?? ''),
    String(to?.location?.name ?? ''),
  ];
  const numeric = [transit.distance_km, transit.duration_seconds, transit.speed_kmh].map((value) => String(value ?? ''));
  const reasons = [String(transit.eastward_reason ?? ''), String(transit.route_reason ?? '')];
  return [...text, ...numeric, ...reasons];
}

function cellsMatch(actual, expected) {
  return actual.length === expected.length && expected.every((value, index) => htmlValueMatches(actual[index], value));
}

function htmlValueMatches(actual, value) {
  const escaped = escapeHtml(value);
  return actual === escaped || actual === escaped.replaceAll('&#39;', "'");
}
