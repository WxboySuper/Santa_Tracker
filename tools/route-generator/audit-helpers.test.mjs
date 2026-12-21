import { describe, expect, it } from 'vitest';
import { escapeHtml, safeOffsetMinutes } from './audit-helpers.mjs';

describe('pinned retime helpers', () => {
  it('escapes values used in HTML text and attributes', () => {
    expect(escapeHtml('a"&<b>')).toBe('a&quot;&amp;&lt;b&gt;');
  });

  it('uses the candidate offset when the route offset is missing or invalid', () => {
    expect(safeOffsetMinutes(undefined, 60)).toBe(60);
    expect(safeOffsetMinutes(null, 60)).toBe(60);
    expect(safeOffsetMinutes('', 60)).toBe(60);
    expect(safeOffsetMinutes('  ', 60)).toBe(60);
    expect(safeOffsetMinutes(false, 60)).toBe(60);
    expect(safeOffsetMinutes('bad', 60)).toBe(60);
    expect(safeOffsetMinutes(5.5, 330)).toBe(330);
  });
});

describe('pinned review artifact validation', () => {
  it('rejects a review row whose arrival differs from the route document', async () => {
    const { reviewRowsMatchRoute } = await import('./audit-helpers.mjs');
    const routeNodes = [{
      id: 'stop-1', type: 'DELIVERY', location: { name: 'Test', country_code: 'US', admin1_code: '', timezone: 'Etc/UTC', lat: 1, lng: 2 },
      schedule: { arrival_utc: '2026-12-24T10:00:00.000Z', local_arrival_time: '10:00' },
      stop_experience: { stop_tier: 'city', duration_seconds: 20 }, transit_to_here: { distance_km: 10, speed_kmh: 500 }, notes: 'source',
    }];
    const row = '<tr data-stop-id="stop-1">' + ['1','Test','United States','','2026-12-24T10:01:00.000Z','10:01','Etc/UTC','1.00000, 2.00000','city','city','20','10','500','','source'].map((value) => `<td>${value}</td>`).join('') + '</tr>';
    expect(reviewRowsMatchRoute(routeNodes, row, { US: 'United States' })).toBe(false);
  });
});

describe('pinned review artifact completeness', () => {
  it('rejects stale tier and source cells', async () => {
    const { reviewRowsMatchRoute } = await import('./audit-helpers.mjs');
    const node = { id: 'stop-1', type: 'DELIVERY', location: { name: 'Test', country_code: 'US', region: 'United States', admin1_code: '', timezone: 'Etc/UTC', lat: 1, lng: 2 }, schedule: { arrival_utc: 'a', local_arrival_time: 'b' }, stop_experience: { stop_tier: 'city', duration_seconds: 20 }, transit_to_here: { distance_km: 10, speed_kmh: 500 }, comment: 'city', notes: 'source' };
    const cells = ['1','Test','United States','','a','b','Etc/UTC','1.00000, 2.00000','city','wrong-tier','20','10','500','','wrong-source'];
    const row = `<tr data-stop-id="stop-1">${cells.map((value) => `<td>${value}</td>`).join('')}</tr>`;
    expect(reviewRowsMatchRoute([node], row)).toBe(false);
  });
});

describe('approved overseas France tags', () => {
  it('binds the six corrections to stable candidate IDs', async () => {
    const { APPROVED_COUNTRY_BY_CANDIDATE_ID } = await import('./audit-helpers.mjs');
    expect(APPROVED_COUNTRY_BY_CANDIDATE_ID).toEqual({
      'ne-1159146067': 'YT', 'ne-1159150179': 'RE', 'ne-1159143187': 'RE',
      'ne-1159140257': 'MQ', 'ne-1159143181': 'GP', 'ne-1159143177': 'GP',
    });
  });
});

describe('pinned review route and leg validation', () => {
  it('rejects stale coordinate and category cells', async () => {
    const { reviewRowsMatchRoute } = await import('./audit-helpers.mjs');
    const node = { id: 'stop-1', type: 'DELIVERY', location: { name: 'Test', country_code: 'US', region: 'United States', timezone: 'Etc/UTC', lat: 1, lng: 2 }, schedule: { arrival_utc: 'a', local_arrival_time: 'b' }, stop_experience: { stop_tier: 'city', duration_seconds: 20 }, transit_to_here: { distance_km: 10, speed_kmh: 500 }, comment: 'city', notes: 'source' };
    const cells = ['1','Test','United States','','a','b','Etc/UTC','9.00000, 9.00000','wrong-category','city','20','10','500','','source'];
    const row = `<tr data-stop-id="stop-1">${cells.map((value) => `<td>${value}</td>`).join('')}</tr>`;
    expect(reviewRowsMatchRoute([node], row)).toBe(false);
  });

  it('expects the first leg, from the North Pole, to be labelled launch', async () => {
    const { reviewLegRowsMatchRoute } = await import('./audit-helpers.mjs');
    const nodes = [
      { type: 'START', location: { name: 'North Pole' } },
      { type: 'DELIVERY', location: { name: 'Test' }, transit_to_here: { distance_km: 10, duration_seconds: 20, speed_kmh: 1800 } },
    ];
    const page = (kind) => `<h2>Every leg, including launch and return</h2><table><tbody><tr><td>1</td><td>${kind}</td><td>North Pole</td><td>Test</td><td>10</td><td>20</td><td>1800</td><td></td><td></td></tr></tbody></table>`;
    expect(reviewLegRowsMatchRoute(nodes, page('launch'))).toBe(true);
    expect(reviewLegRowsMatchRoute(nodes, page('delivery'))).toBe(false);
  });

  it('rejects stale launch, delivery, or return leg cells', async () => {
    const { reviewLegRowsMatchRoute } = await import('./audit-helpers.mjs');
    const nodes = [
      { type: 'START', location: { name: 'North Pole' } },
      { type: 'DELIVERY', location: { name: 'Test' }, transit_to_here: { distance_km: 10, duration_seconds: 20, speed_kmh: 1800 } },
      { type: 'END', location: { name: 'North Pole' }, transit_to_here: { distance_km: 10, duration_seconds: 20, speed_kmh: 1800, eastward_reason: 'return' } },
    ];
    const html = '<h2>Every leg, including launch and return</h2><table><tbody><tr><td>1</td><td>delivery</td><td>North Pole</td><td>Test</td><td>10</td><td>20</td><td>1800</td><td></td><td></td></tr><tr><td>2</td><td>return</td><td>Test</td><td>North Pole</td><td>10</td><td>20</td><td>1800</td><td>wrong</td><td></td></tr></tbody></table>';
    expect(reviewLegRowsMatchRoute(nodes, html)).toBe(false);
  });
});
