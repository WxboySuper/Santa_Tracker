import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderMap, loadGeneratorInputs } from './generate-core';

const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const routePath = resolve(root, 'docs/planning/route-2026-draft/route.json');
const templatePath = resolve(root, 'tools/route-generator/map-template.html');
const mapPath = resolve(root, 'docs/planning/route-2026-draft/map.html');
const [route, template, inputs] = await Promise.all([
  readFile(routePath, 'utf8').then((text) => JSON.parse(text) as { route_nodes: Record<string, unknown>[] }),
  readFile(templatePath, 'utf8'),
  loadGeneratorInputs({ seed: 2026 }),
]);
await writeFile(mapPath, renderMap(route, template, inputs.countryNames), 'utf8');
console.log(`Rendered current ${route.route_nodes.filter((node) => node.type === 'DELIVERY').length}-stop route map.`);
