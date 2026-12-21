import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** Top-level folders outside apps/web and packages that the web app bundles (for example `content`). */
function bundledOutsideFolders(dir = new URL('../apps/web/src/', import.meta.url), found = new Set()) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) bundledOutsideFolders(new URL(`${entry.name}/`, dir), found);
    else if (/\.tsx?$/.test(entry.name) && !entry.name.includes('.test.')) {
      for (const match of readFileSync(new URL(entry.name, dir), 'utf8').matchAll(/from\s+["'](?:\.\.\/){4,}([a-z-]+)\//g)) {
        if (!['apps', 'packages'].includes(match[1])) found.add(match[1]);
      }
    }
  }
  return found;
}

describe('deploy workflow trigger paths', () => {
  it('redeploys when bundled files outside the app change', () => {
    const workflow = read('../.github/workflows/deploy-cloudflare-workers.yml');
    const folders = [...bundledOutsideFolders()];
    expect(folders).toContain('content');
    for (const folder of folders) expect(workflow).toContain(`- '${folder}/**'`);
  });
});
