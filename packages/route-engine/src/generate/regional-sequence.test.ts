import { describe, expect, it } from 'vitest';
import { applyRegionalMoves, applyRegionalSequences } from './orienteering';
import type { Candidate } from './types';

function stop(id: string, lat: number, lng: number): Candidate {
  return { id, name: id, country: 'US', lat, lng, timezone: 'America/Los_Angeles', utcOffsetMinutes: -480, category: 'populated', population: 1 };
}

const before = stop('before', 40, -100);
const denver = stop('denver', 39.7, -105);
const la = stop('la', 34, -118.2);
const seattle = stop('seattle', 47.6, -122.3);
const tacoma = stop('tacoma', 47.25, -122.45);
const anchorage = stop('anchorage', 61.2, -149.9);
const honolulu = stop('honolulu', 21.3, -157.9);
const after = stop('after', 20, -160);

describe('applyRegionalSequences', () => {
  it('reorders listed stops as a block and puts unlisted stops in the cheapest gap', () => {
    const order = [before, la, tacoma, denver, seattle, honolulu, after];
    const result = applyRegionalSequences(order, [], [['denver', 'seattle', 'la', 'honolulu']]);
    expect(result.map((place) => place.id)).toEqual(['before', 'denver', 'seattle', 'tacoma', 'la', 'honolulu', 'after']);
  });

  it('adds listed pool stops the optimiser left out and skips unknown ids', () => {
    const order = [before, seattle, honolulu];
    const result = applyRegionalSequences(order, [anchorage], [['seattle', 'missing', 'anchorage', 'honolulu']]);
    expect(result.map((place) => place.id)).toEqual(['before', 'seattle', 'anchorage', 'honolulu']);
  });

  it('leaves the order alone when fewer than two listed stops are in the route', () => {
    const order = [before, seattle, honolulu];
    expect(applyRegionalSequences(order, [anchorage], [['seattle', 'anchorage']])).toEqual(order);
  });
});

describe('applyRegionalMoves', () => {
  it('moves a stop to sit right after its anchor', () => {
    const order = [before, denver, la, seattle, honolulu];
    expect(applyRegionalMoves(order, [{ stop: 'denver', after: 'seattle' }]).map((place) => place.id))
      .toEqual(['before', 'la', 'seattle', 'denver', 'honolulu']);
  });

  it('skips moves whose stops are not both in the route', () => {
    const order = [before, denver, honolulu];
    expect(applyRegionalMoves(order, [{ stop: 'denver', after: 'missing' }, { stop: 'missing', after: 'before' }])).toEqual(order);
  });
});
