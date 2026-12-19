import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { christmasUtcOffset, withinCountryBounds } from './refresh-validation.mjs';
import { escapeHtml, safeOffsetMinutes, transitEastwardReason } from './retime-pinned-helpers.mjs';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const places = readJson('./data/places.json');
const curated = readJson('./data/curated.json');
const aliases = readJson('./data/country-codes.json').aliases;
const excluded = new Set(['AQ', 'BV', 'HM', 'IO', 'TF', 'UM']);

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
const all = [...places, ...curated];

function normalizedName(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function distanceKm(a, b) {
  const radians = (value) => value * Math.PI / 180;
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function assertNoNearbyDuplicateNames(group) {
  for (let i = 0; i < group.length; i += 1) {
    for (let j = i + 1; j < group.length; j += 1) {
      expect(distanceKm(group[i], group[j]), `${group[i].name} appears twice within 100 km`).toBeGreaterThanOrEqual(100);
    }
  }
}

function assertUniqueNearbyNames(places) {
  const groups = new Map();
  for (const place of places) {
    const key = `${place.country}:${normalizedName(place.name)}`;
    const group = groups.get(key) ?? [];
    group.push(place);
    groups.set(key, group);
  }
  for (const group of groups.values()) assertNoNearbyDuplicateNames(group);
}

describe('route candidate data', () => {
  it('covers every permanently inhabited ISO 3166-1 country and territory', () => {
    const covered = new Set(all.map((place) => place.country));
    for (const code of new Set(Object.values(aliases))) {
      if (!excluded.has(code)) expect(covered.has(code), `${code} has no candidate`).toBe(true);
    }
  });

  it('keeps every candidate inside its committed country bounds with a correct Christmas 2026 offset', () => {
    for (const place of all) {
      expect(withinCountryBounds(place.country, place.lat, place.lng), `${place.id} outside ${place.country}`).toBe(true);
      expect(place.utcOffsetMinutes, `${place.id} offset for ${place.timezone}`).toBe(christmasUtcOffset(place.timezone));
      expect(place.name.includes('\uFFFD'), `${place.id} contains a replacement character`).toBe(false);
    }
  });

  it('keeps Tromsø spelled correctly and removes duplicate nearby names', () => {
    expect(curated.find((place) => place.id === 'Q26087')?.name).toMatch(/^Tromsø(?: Municipality)?$/);
    assertUniqueNearbyNames(all);
  });
});

describe('pinned review artifact validation', () => {
  it('rejects a review row whose arrival differs from the route document', async () => {
    const { reviewRowsMatchRoute } = await import('./retime-pinned-helpers.mjs');
    const routeNodes = [{
      id: 'stop-1', type: 'DELIVERY', location: { name: 'Test', country_code: 'US', admin1_code: '', timezone: 'Etc/UTC', lat: 1, lng: 2 },
      schedule: { arrival_utc: '2026-12-24T10:00:00.000Z', local_arrival_time: '10:00' },
      stop_experience: { stop_tier: 'city', duration_seconds: 20 }, transit_to_here: { distance_km: 10, speed_kmh: 500 }, notes: 'source',
    }];
    const row = '<tr data-stop-id="stop-1">' + ['1','Test','United States','','2026-12-24T10:01:00.000Z','10:01','Etc/UTC','1.00000, 2.00000','city','city','20','10','500','','source'].map((value) => `<td>${value}</td>`).join('') + '</tr>';
    expect(reviewRowsMatchRoute(routeNodes, row, { US: 'United States' })).toBe(false);
  });
});


describe('pinned transit reason helpers', () => {
  it('labels a return leg only when its geometry is eastward', async () => {
    const { transitEastwardReason } = await import('./retime-pinned-helpers.mjs');
    expect(transitEastwardReason('return', true, undefined)).toBe('return');
  });
});

describe('pinned schedule validation', () => {
  it('rejects a speed above the committed route ceiling and a late return', async () => {
    const { validatePinnedSchedule } = await import('./retime-pinned-helpers.mjs');
    const nodes = [
      { type: 'START', transit_to_here: null },
      { type: 'DELIVERY', transit_to_here: { speed_kmh: 25001 } },
      { type: 'END', schedule: { arrival_utc: '2026-12-25T14:00:01.000Z' }, transit_to_here: { speed_kmh: 12000 } },
    ];
    expect(validatePinnedSchedule(nodes, 25000, '2026-12-25T14:00:00.000Z')).toEqual(expect.arrayContaining(['maximum leg speed exceeds 25000 km/h', 'return arrives after 2026-12-25T14:00:00.000Z']));
  });
});

describe('pinned artifact publication ordering', () => {
  it('does not publish the route when a planning artifact write fails', async () => {
    const { publishAfterArtifacts } = await import('./retime-pinned-helpers.mjs');
    const publish = vi.fn();
    await expect(publishAfterArtifacts(async () => { throw new Error('map render failed'); }, publish)).rejects.toThrow('map render failed');
    expect(publish).not.toHaveBeenCalled();
  });
});

describe('pinned review artifact completeness', () => {
  it('rejects stale tier and source cells', async () => {
    const { reviewRowsMatchRoute } = await import('./retime-pinned-helpers.mjs');
    const node = { id: 'stop-1', type: 'DELIVERY', location: { name: 'Test', country_code: 'US', region: 'United States', admin1_code: '', timezone: 'Etc/UTC', lat: 1, lng: 2 }, schedule: { arrival_utc: 'a', local_arrival_time: 'b' }, stop_experience: { stop_tier: 'city', duration_seconds: 20 }, transit_to_here: { distance_km: 10, speed_kmh: 500 }, comment: 'city', notes: 'source' };
    const cells = ['1','Test','United States','','a','b','Etc/UTC','1.00000, 2.00000','city','wrong-tier','20','10','500','','wrong-source'];
    const row = `<tr data-stop-id="stop-1">${cells.map((value) => `<td>${value}</td>`).join('')}</tr>`;
    expect(reviewRowsMatchRoute([node], row)).toBe(false);
  });
});

describe('pinned retimer invariants', () => {
  it('keeps pure travel arrivals, custom dwell, and rejects unsupported nodes or nonpositive legs', async () => {
    const { arrivalAfterTravel, retimedStopDuration, routeShapeIsSupported, positiveTransitSeconds } = await import('./retime-pinned-helpers.mjs');
    expect(arrivalAfterTravel(1000, 500)).toBe(1500);
    expect(retimedStopDuration(90, 20)).toBe(90);
    expect(routeShapeIsSupported([{ type: 'START' }, { type: 'PAUSE' }, { type: 'END' }])).toBe(false);
    expect(() => positiveTransitSeconds(0, 'Test')).toThrow('Non-positive transit time into Test');
  });
});

describe('approved overseas France tags', () => {
  it('binds the six corrections to stable candidate IDs', async () => {
    const { APPROVED_COUNTRY_BY_CANDIDATE_ID } = await import('./retime-pinned-helpers.mjs');
    expect(APPROVED_COUNTRY_BY_CANDIDATE_ID).toEqual({
      'ne-1159146067': 'YT', 'ne-1159150179': 'RE', 'ne-1159143187': 'RE',
      'ne-1159140257': 'MQ', 'ne-1159143181': 'GP', 'ne-1159143177': 'GP',
    });
  });
});

describe('pinned review route and leg validation', () => {
  it('rejects stale coordinate and category cells', async () => {
    const { reviewRowsMatchRoute } = await import('./retime-pinned-helpers.mjs');
    const node = { id: 'stop-1', type: 'DELIVERY', location: { name: 'Test', country_code: 'US', region: 'United States', timezone: 'Etc/UTC', lat: 1, lng: 2 }, schedule: { arrival_utc: 'a', local_arrival_time: 'b' }, stop_experience: { stop_tier: 'city', duration_seconds: 20 }, transit_to_here: { distance_km: 10, speed_kmh: 500 }, comment: 'city', notes: 'source' };
    const cells = ['1','Test','United States','','a','b','Etc/UTC','9.00000, 9.00000','wrong-category','city','20','10','500','','source'];
    const row = `<tr data-stop-id="stop-1">${cells.map((value) => `<td>${value}</td>`).join('')}</tr>`;
    expect(reviewRowsMatchRoute([node], row)).toBe(false);
  });

  it('rejects stale launch, delivery, or return leg cells', async () => {
    const { reviewLegRowsMatchRoute } = await import('./retime-pinned-helpers.mjs');
    const nodes = [
      { type: 'START', location: { name: 'North Pole' } },
      { type: 'DELIVERY', location: { name: 'Test' }, transit_to_here: { distance_km: 10, duration_seconds: 20, speed_kmh: 1800 } },
      { type: 'END', location: { name: 'North Pole' }, transit_to_here: { distance_km: 10, duration_seconds: 20, speed_kmh: 1800, eastward_reason: 'return' } },
    ];
    const html = '<h2>Every leg, including launch and return</h2><table><tbody><tr><td>1</td><td>delivery</td><td>North Pole</td><td>Test</td><td>10</td><td>20</td><td>1800</td><td></td><td></td></tr><tr><td>2</td><td>return</td><td>Test</td><td>North Pole</td><td>10</td><td>20</td><td>1800</td><td>wrong</td><td></td></tr></tbody></table>';
    expect(reviewLegRowsMatchRoute(nodes, html)).toBe(false);
  });
});

describe('canonical return-leg reason', () => {
  it('leaves the return reason empty when pole-aware geometry is not eastward', async () => {
    const { transitEastwardReason } = await import('./retime-pinned-helpers.mjs');
    expect(transitEastwardReason('return', false)).toBeUndefined();
    expect(transitEastwardReason('return', true)).toBe('return');
  });
});

describe('pinned artifact transaction', () => {
  it('restores earlier files when a staged rename fails midway', async () => {
    const { publishStagedFiles } = await import('./retime-pinned-helpers.mjs');
    const files = new Map([['stage-a','new-a'],['stage-b','new-b'],['target-a','old-a'],['target-b','old-b']]);
    let renameCount = 0;
    const fsApi = {
      access: async (path) => { if (!files.has(path)) throw new Error(`missing ${path}`); },
      copyFile: async (source, target) => files.set(target, files.get(source)),
      rename: async (source, target) => {
        renameCount += 1;
        if (renameCount === 2) throw new Error('rename failed');
        files.set(target, files.get(source));
        files.delete(source);
      },
      unlink: async (path) => files.delete(path),
    };
    await expect(publishStagedFiles([['stage-a','target-a'],['stage-b','target-b']], fsApi)).rejects.toThrow('rename failed');
    expect(files.get('target-a')).toBe('old-a');
    expect(files.get('target-b')).toBe('old-b');
  });

  it('keeps the only backup when rollback itself fails', async () => {
    const { publishStagedFiles } = await import('./retime-pinned-helpers.mjs');
    const files = new Map([['stage-a','new-a'],['stage-b','new-b'],['target-a','old-a'],['target-b','old-b']]);
    let renameCount = 0;
    const fsApi = {
      access: async (path) => { if (!files.has(path)) throw new Error(`missing ${path}`); },
      copyFile: async (source, target) => files.set(target, files.get(source)),
      rename: async (source, target) => {
        renameCount += 1;
        if (renameCount === 2 || renameCount === 3) throw new Error('rename failed');
        files.set(target, files.get(source));
        files.delete(source);
      },
      unlink: async (path) => files.delete(path),
    };
    await expect(publishStagedFiles([['stage-a','target-a'],['stage-b','target-b']], fsApi)).rejects.toThrow('rename failed');
    expect([...files.entries()].some(([path, value]) => path.includes('retime-backup') && value === 'old-a')).toBe(true);
  });

  it('checks every staged source before replacing any target', async () => {
    const { publishStagedFiles } = await import('./retime-pinned-helpers.mjs');
    const files = new Map([['stage-a','new-a'],['target-a','old-a'],['target-b','old-b']]);
    let renameCount = 0;
    const fsApi = {
      access: async (path) => { if (!files.has(path)) throw new Error(`missing ${path}`); },
      copyFile: async (source, target) => files.set(target, files.get(source)),
      rename: async (source, target) => { renameCount++; files.set(target, files.get(source)); files.delete(source); },
      unlink: async (path) => files.delete(path),
    };
    await expect(publishStagedFiles([['stage-a','target-a'],['stage-b','target-b']], fsApi)).rejects.toThrow('missing stage-b');
    expect(renameCount).toBe(0);
    expect(files.get('target-a')).toBe('old-a');
  });
});

describe('pinned schedule limit validation', () => {
  it('rejects missing or non-finite configured speed limits', async () => {
    const { validatePinnedSchedule } = await import('./retime-pinned-helpers.mjs');
    expect(() => validatePinnedSchedule([], undefined, '2026-12-25T14:00:00.000Z')).toThrow('Pinned speed limits must be finite numbers');
    expect(() => validatePinnedSchedule([], 25000, '2026-12-25T14:00:00.000Z', Number.NaN)).toThrow('Pinned speed limits must be finite numbers');
  });
});

describe('pinned present allocation', () => {
  it('preserves null and missing present allocations without converting them to zero', async () => {
    const { presentAllocationValue } = await import('./retime-pinned-helpers.mjs');
    expect(presentAllocationValue(null)).toBeNull();
    expect(presentAllocationValue(undefined)).toBeUndefined();
    expect(presentAllocationValue(7)).toBe(7);
  });
});

describe('pinned pacing seed arrivals', () => {
  it('targets the local window opening before absorbHolds removes the wait', async () => {
    const { arrivalAfterTravel } = await import('./retime-pinned-helpers.mjs');
    expect(arrivalAfterTravel(1000, 500, 2000)).toBe(2000);
    expect(arrivalAfterTravel(1000, 500, 1200)).toBe(1500);
  });
});

describe('pinned inserted stop coverage metadata', () => {
  it('preserves mandatory coverage flags and reasons from the candidate', async () => {
    const { pinnedCoverageFields } = await import('./retime-pinned-helpers.mjs');
    expect(pinnedCoverageFields({ mandatoryCoverageStop: true, mandatoryCoverageReason: 'country coverage' })).toEqual({
      mandatory_coverage: true,
      mandatory_coverage_reason: 'country coverage',
    });
  });
});

describe('pinned route reason metadata', () => {
  it('recomputes a route reason for a newly adjacent long leg', async () => {
    const { longLegReason } = await import('../../packages/route-engine/src/generate/route-reasons.ts');
    const reason = longLegReason(
      { lat: 0, lng: 0 },
      { lat: 0, lng: 40, country: 'US', mandatoryCoverageStop: true, mandatoryCoverageReason: 'priority metro coverage (Test)' },
    );
    expect(reason).toContain('polar launch to US');
  });
});

describe('pinned staging retention', () => {
  it('retains the staged recovery files when publication fails', async () => {
    const { cleanupStagingDirectory } = await import('./retime-pinned-helpers.mjs');
    const remove = vi.fn();
    await cleanupStagingDirectory('stage', false, remove);
    expect(remove).not.toHaveBeenCalled();
  });
});
