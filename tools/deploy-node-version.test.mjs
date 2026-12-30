import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const cli = 'apps/web/node_modules/cf/package.json';

/** Major, minor and patch as one comparable number. A part that is not written counts as zero. */
function rank(version) {
  const [major, minor = 0, patch = 0] = version.split('.').map(Number);
  return major * 1e8 + minor * 1e4 + patch;
}

describe('deploy Node version', () => {
  it('is new enough for the Cloudflare CLI that deploys the app', () => {
    expect(existsSync(resolve(root, cli)), `${cli} is missing: run pnpm install first`).toBe(true);
    const [, pinned] = read('.github/workflows/deploy-cloudflare-workers.yml').match(/node-version:\s*'?([\d.]+)/);
    const [, needed] = JSON.parse(read(cli)).engines.node.match(/>=\s*([\d.]+)/);
    expect(rank(pinned)).toBeGreaterThanOrEqual(rank(needed));
  });
});
