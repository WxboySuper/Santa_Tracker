import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourceRoot = resolve(root, 'apps/web/src');
// Folders that need no path of their own: already watched, or outside the repo.
const ignored = new Set(['..', 'apps', 'packages']);

/** The web app's source files, tests aside. */
function sourceFiles() {
  return readdirSync(sourceRoot, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name) && !entry.name.includes('.test.'))
    .map((entry) => resolve(entry.parentPath, entry.name));
}

/** The top-level folder a relative import lands in, or null when it stays inside an ignored folder. */
function outsideFolder(file, specifier) {
  const [folder, ...rest] = relative(root, resolve(dirname(file), specifier)).split(sep);
  if (rest.length === 0) return null;
  return ignored.has(folder) ? null : folder;
}

/** Top-level folders outside apps and packages that the web app bundles (for example `content`). */
function bundledOutsideFolders() {
  const imports = sourceFiles().flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/from\s+["'](\.[^"']+)["']/g)].map((match) => outsideFolder(file, match[1])));
  return [...new Set(imports.filter(Boolean))];
}

describe('deploy workflow trigger paths', () => {
  it('redeploys when bundled files outside the app change', () => {
    const workflow = readFileSync(resolve(root, '.github/workflows/deploy-cloudflare-workers.yml'), 'utf8');
    const folders = bundledOutsideFolders();
    expect(folders).toContain('content');
    for (const folder of folders) expect(workflow).toContain(`- '${folder}/**'`);
  });
});
