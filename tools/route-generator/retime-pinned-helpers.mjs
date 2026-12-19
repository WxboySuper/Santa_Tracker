export function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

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
    const cells = [...body.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((cell) => decodeHtml(cell[1]));
    const location = node.location ?? {};
    const schedule = node.schedule ?? {};
    const experience = node.stop_experience ?? {};
    const transit = node.transit_to_here ?? {};
    const values = new Map([
      [0, String(index + 1)], [1, String(location.name ?? '')], [2, String(location.region ?? countryNames[location.country_code] ?? location.country_code ?? '')],
      [3, String(location.admin1_code ?? '')], [4, String(schedule.arrival_utc ?? '')], [5, String(schedule.local_arrival_time ?? '')],
      [6, String(location.timezone ?? '')], [10, String(experience.duration_seconds ?? '')],
      [11, String(transit.distance_km ?? '')], [12, String(transit.speed_kmh ?? '')], [13, String(transit.eastward_reason ?? '')],
    ]);
    return decodeHtml(id) === String(node.id) && cells.length === 15 && [...values].every(([cellIndex, value]) => cells[cellIndex] === value);
  });
}

export function transitEastwardReason(kind, isEastward, reason) {
  if (kind === 'return') return 'return';
  return isEastward ? reason : undefined;
}

function decodeHtml(value) {
  return value.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
}
