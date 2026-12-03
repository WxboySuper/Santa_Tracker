import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { LegacyRouteFixtureSchema } from '@santa-tracker/contracts';
import type { AuditCheck } from '../../packages/route-engine/src/generate/audit';
import { renderMap } from './generate-core';

const PNG_MAPS = ['world-route.png', 'north-america-route.png'];

type MapManifest = {
  routeSha256?: string;
  deliveryCount?: number;
  images?: Record<string, string>;
};

function hash(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

async function verifyPngs(directory: string, nodes: unknown[], count: number): Promise<AuditCheck[]> {
  const manifestPath = resolve(directory, 'maps/manifest.json');
  try {
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as MapManifest;
    const routeMatches = manifest.routeSha256 === hash(JSON.stringify(nodes)) && manifest.deliveryCount === count;
    return await Promise.all(PNG_MAPS.map(async (file) => {
      const bytes = await readFile(resolve(directory, 'maps', file));
      const pass = routeMatches && manifest.images?.[file] === hash(bytes);
      return {
        name: file,
        pass,
        detail: pass ? `Image and manifest match the ordered route with ${count} deliveries` : 'Image or route differs from the map manifest',
      };
    }));
  } catch (error) {
    return [{ name: 'PNG maps', pass: false, detail: error instanceof Error ? error.message : String(error) }];
  }
}

export async function verifyRouteArtifacts(directory: string, document: unknown,
  countryNames: Record<string, string>): Promise<AuditCheck[]> {
  const parsed = LegacyRouteFixtureSchema.safeParse(document);
  if (!parsed.success) return [{ name: 'Artifact inputs', pass: false, detail: 'Route does not pass its schema' }];

  const nodes = (document as { route_nodes: Record<string, unknown>[] }).route_nodes;
  const deliveries = parsed.data.route_nodes.filter((node) => node.type === 'DELIVERY');
  const read = (name: string) => readFile(resolve(directory, name), 'utf8');
  const [map, review, template] = await Promise.allSettled([
    read('map.html'), read('review.html'), readFile(new URL('./map-template.html', import.meta.url), 'utf8'),
  ]);
  if (map.status !== 'fulfilled' || review.status !== 'fulfilled' || template.status !== 'fulfilled') {
    return [{ name: 'HTML artifacts', pass: false, detail: 'Could not read map, review, or map template' }];
  }
  const rowIds = [...review.value.matchAll(/<tr data-stop-id="([^"]+)">/g)].map((row) => row[1]);
  const reviewMatches = rowIds.length === deliveries.length &&
    deliveries.every((node, index) => node.id === rowIds[index]);
  return [
    { name: 'Interactive map order', pass: map.value === renderMap({ route_nodes: nodes }, template.value, countryNames),
      detail: `Compared map.html with the ${deliveries.length} deliveries in route.json` },
    { name: 'Review table order', pass: reviewMatches, detail: `${rowIds.length} review rows for ${deliveries.length} deliveries` },
    ...await verifyPngs(directory, nodes, deliveries.length),
  ];
}
