import { describe, expect, it } from 'vitest';
import { routeNodesToContractRoute } from '../route-bridge';
import { LegacyRouteFixtureSchema } from '@santa-tracker/contracts';
import { loadRouteNodesRaw } from '../locations';
import { generateRoute, type Candidate, DEFAULT_GENERATOR_LIMITS } from '../../../../../packages/route-engine/src/generate/generator';

const places: Candidate[] = Array.from({ length: 10 }, (_, index) => ({
  id: `test-${index}`, name: `Test ${index}`, country: 'US', lat: 35, lng: -109 - index * 0.5,
  timezone: 'America/Denver', utcOffsetMinutes: -420, population: 2_000_000, category: index % 2 ? 'hub' : 'cultural',
}));

describe('generated legacy route compatibility', () => {
  it('loads draft nodes and converts every one into the contract route', async () => {
    const generated = generateRoute(places, { ...DEFAULT_GENERATOR_LIMITS, useOrienteering: false, weights: { hub: 50, cultural: 50 } });
    expect(LegacyRouteFixtureSchema.safeParse(generated.document).success).toBe(true);
    const rawNodes = await loadRouteNodesRaw(JSON.stringify(generated.document));
    const converted = routeNodesToContractRoute(rawNodes);
    expect(rawNodes).toHaveLength(places.length + 2);
    expect(rawNodes[0]?.type).toBe('START');
    expect(rawNodes.at(-1)?.type).toBe('END');
    // The launch and return nodes are legs Santa flies, so they are timed stops too.
    expect(converted.route.stops).toHaveLength(places.length + 2);
  }, 15_000);
});
