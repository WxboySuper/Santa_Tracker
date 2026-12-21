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

function legKind(from, to) {
  if (from?.type === 'START') return 'launch';
  return to?.type === 'END' ? 'return' : 'delivery';
}

function expectedLegCells(from, to, index) {
  const transit = to?.transit_to_here ?? {};
  const text = [
    String(index + 1), legKind(from, to), String(from?.location?.name ?? ''),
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
