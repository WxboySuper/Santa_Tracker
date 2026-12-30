import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const minor = (version) => version.split('.').slice(0, 2).map(Number);

describe('deploy Node version', () => {
  it('is new enough for the Cloudflare CLI that deploys the app', () => {
    const [, pinned] = read('.github/workflows/deploy-cloudflare-workers.yml').match(/node-version:\s*'?([\d.]+)/);
    const [, needed] = JSON.parse(read('apps/web/node_modules/cf/package.json')).engines.node.match(/>=\s*([\d.]+)/);
    const [major, patchLine] = minor(pinned);
    const [neededMajor, neededLine] = minor(needed);
    expect(major > neededMajor || (major === neededMajor && patchLine >= neededLine)).toBe(true);
  });
});
