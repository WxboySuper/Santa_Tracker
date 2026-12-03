import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { verifyRouteSnapshot } from '../../packages/route-engine/src/generate/verify-snapshot';
import { verifyRouteArtifacts } from './verify-artifacts';

const directory = resolve('docs/planning/route-2026-draft');
const document: unknown = JSON.parse(await readFile(resolve(directory, 'route.json'), 'utf8'));
const countryNames = JSON.parse(await readFile(new URL('./data/country-names.json', import.meta.url), 'utf8')) as Record<string, string>;
const checks = [...verifyRouteSnapshot(document), ...await verifyRouteArtifacts(directory, document, countryNames)];
for (const check of checks) console.log(`${check.pass ? 'PASS' : 'FAIL'} ${check.name}  ${check.detail}`);
console.log(`${checks.filter((check) => check.pass).length}/${checks.length} checks passed.`);
if (checks.some((check) => !check.pass)) process.exitCode = 1;
