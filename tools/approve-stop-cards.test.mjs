import { describe, expect, it } from 'vitest';
import { copyFile, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseApprovedRows, selectApprovedCards, writeCardsAtomically } from './approve-stop-cards.mjs';

const sources = ['https://example.org/place', 'https://example.org/topic'];
const note = 'This town holds a winter market each December, drawing visitors to its old central square.';
const row = (id = 'Q1', text = note, urls = sources.map((url) => `<${url}>`).join('<br>'), verdict = 'pass') =>
  `| \`${id}\` | Example town | ${text} | ${urls} | ${verdict} |`;
const card = (overrides = {}) => ({
  place_id: 'Q1',
  note,
  sources,
  topic_key: 'winter-market',
  country: 'Exampleland',
  photo: null,
  review_status: 'draft',
  ...overrides,
});

async function createApprovalFixture(prefix, cards, review) {
  const directory = await realpath(await mkdtemp(join(tmpdir(), `santa-stop-card-${prefix}-`)));
  const scriptPath = join(directory, 'tools', 'approve-stop-cards.mjs');
  const cardsPath = join(directory, 'content', 'stop-cards.json');
  const reviewPath = join(directory, 'docs', 'planning', 'stop-cards-review-2026-12.md');
  await Promise.all([
    mkdir(join(directory, 'tools'), { recursive: true }),
    mkdir(join(directory, 'content'), { recursive: true }),
    mkdir(join(directory, 'docs', 'planning'), { recursive: true }),
  ]);
  await copyFile(new URL('./approve-stop-cards.mjs', import.meta.url), scriptPath);
  await writeFile(cardsPath, `${JSON.stringify(cards)}\n`);
  await writeFile(reviewPath, review);
  return { directory, scriptPath, cardsPath };
}

describe('stop card approval review parsing', () => {
  it('captures the reviewed card text and source URLs', () => {
    expect(parseApprovedRows(row())).toEqual([{ placeId: 'Q1', note, sources, lineNumber: 1 }]);
  });

  it('reports the line of a passing row with an extra table separator', () => {
    expect(() => parseApprovedRows(`| Stop ID | Name | Card text | Sources | Verdict |\n${row('Q1', `${note} | extra`)}`))
      .toThrow('Review sheet line 2: pass row has an invalid table layout');
  });

  it('reports the line of a passing row missing a table border', () => {
    expect(() => parseApprovedRows(row().slice(1)))
      .toThrow('Review sheet line 1: pass row has an invalid table layout');
  });

  it('reports the line of a passing row whose ID lost its backticks', () => {
    expect(() => parseApprovedRows(row().replace('`Q1`', 'Q1')))
      .toThrow('Review sheet line 1: pass row has an invalid stop ID cell');
  });

  it('rejects a passing row with no note', () => {
    expect(() => parseApprovedRows(row('Q1', '*(no note)*')))
      .toThrow('Review sheet line 1: pass row has no note');
  });

  it('ignores needs-fix rows', () => {
    expect(parseApprovedRows(row('Q1', note, sources.map((url) => `<${url}>`).join('<br>'), 'needs-fix'))).toEqual([]);
    expect(parseApprovedRows(row('Q1', note, sources.map((url) => `<${url}>`).join('<br>'), 'needs-fix: add evidence'))).toEqual([]);
  });

  it('requires an exact pass verdict and rejects annotated or unknown verdicts', () => {
    for (const verdict of ['passed', 'pass?', 'pass with caveats', '**Pass**', '✅ pass']) {
      expect(() => parseApprovedRows(row('Q1', note, sources.map((url) => `<${url}>`).join('<br>'), verdict)))
        .toThrow('Review sheet line 1: unrecognized verdict');
    }
  });

  it('skips the table header and separator', () => {
    expect(parseApprovedRows('| Stop ID | Name | Card text | Sources | Verdict |\n| --- | --- | --- | --- | --- |')).toEqual([]);
  });
});

describe('stop card approval content check', () => {
  it('prints the exact pending IDs in preview mode without changing card statuses', async () => {
    const secondCard = card({ place_id: 'Q2', note: `${note} A second factual note.` });
    const review = [
      '| Stop ID | Name | Card text | Sources | Verdict |',
      '| --- | --- | --- | --- | --- |',
      row(),
      row('Q2', secondCard.note),
    ].join('\n');
    const fixture = await createApprovalFixture('preview-ids', [card(), secondCard], review);

    try {
      const result = spawnSync(process.execPath, [fixture.scriptPath], { encoding: 'utf8' });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('Pending IDs: Q1, Q2');
      expect(JSON.parse(await readFile(fixture.cardsPath, 'utf8')).map((entry) => entry.review_status))
        .toEqual(['draft', 'draft']);
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });

  it('aborts when an already approved card is changed to needs-fix', async () => {
    const passCard = card({ place_id: 'Q2', note: `${note} A second factual note.`, review_status: 'draft' });
    const review = [
      '| Stop ID | Name | Card text | Sources | Verdict |',
      '| --- | --- | --- | --- | --- |',
      row('Q1', note, sources.map((url) => `<${url}>`).join('<br>'), 'needs-fix: verify claim'),
      row('Q2', passCard.note),
    ].join('\n');
    const fixture = await createApprovalFixture('revocation', [card({ review_status: 'approved' }), passCard], review);

    try {
      const result = spawnSync(process.execPath, [fixture.scriptPath, '--apply'], { encoding: 'utf8' });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('Q1 is already approved but its review row is needs-fix');
      expect(JSON.parse(await readFile(fixture.cardsPath, 'utf8')).map((entry) => entry.review_status))
        .toEqual(['approved', 'draft']);
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });

  it('aborts before applying when a stop has both pass and needs-fix rows', async () => {
    const review = [
      '| Stop ID | Name | Card text | Sources | Verdict |',
      '| --- | --- | --- | --- | --- |',
      row('Q1', note, sources.map((url) => `<${url}>`).join('<br>'), 'needs-fix: verify claim'),
      row(),
    ].join('\n');
    const fixture = await createApprovalFixture('conflict', [card()], review);

    try {
      const result = spawnSync(process.execPath, [fixture.scriptPath, '--apply'], { encoding: 'utf8' });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('Q1 has conflicting pass and needs-fix rows');
      expect(JSON.parse(await readFile(fixture.cardsPath, 'utf8'))[0].review_status).toBe('draft');
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });

  it('rejects a needs-fix row with an unknown stop ID', async () => {
    const passCard = card({ place_id: 'Q2', note: `${note} A second factual note.` });
    const review = [
      '| Stop ID | Name | Card text | Sources | Verdict |',
      '| --- | --- | --- | --- | --- |',
      row('Q999', note, sources.map((url) => `<${url}>`).join('<br>'), 'needs-fix: verify claim'),
      row('Q2', passCard.note),
    ].join('\n');
    const fixture = await createApprovalFixture('unknown', [card(), passCard], review);

    try {
      const result = spawnSync(process.execPath, [fixture.scriptPath, '--apply'], { encoding: 'utf8' });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('unknown stop ID Q999');
      expect(JSON.parse(await readFile(fixture.cardsPath, 'utf8')).map((entry) => entry.review_status))
        .toEqual(['draft', 'draft']);
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });

  it('runs the CLI when invoked through a symlink', async () => {
    const fixture = await createApprovalFixture('symlink', [card()], [
      '| Stop ID | Name | Card text | Sources | Verdict |',
      '| --- | --- | --- | --- | --- |',
      row(),
    ].join('\n'));
    const symlinkPath = join(fixture.directory, 'tools', 'approve-stop-cards-link.mjs');

    try {
      try {
        await symlink(fixture.scriptPath, symlinkPath);
      } catch (error) {
        if (process.platform === 'win32' && error.code === 'EPERM') return;
        throw error;
      }
      const result = spawnSync(process.execPath, [symlinkPath, '--apply'], { encoding: 'utf8' });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('Applying 1 draft cards');
      expect(JSON.parse(await readFile(fixture.cardsPath, 'utf8'))[0].review_status).toBe('approved');
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });

  it('accepts a row only when note and ordered sources match the JSON card', () => {
    expect(selectApprovedCards([card()], row()).map((entry) => entry.placeId)).toEqual(['Q1']);
  });

  it('rejects duplicate stop IDs in card data', () => {
    expect(() => selectApprovedCards([card(), card({ note: `${note} Unreviewed copy.` })], row()))
      .toThrow('Stop card data contains duplicate stop ID Q1');
  });

  it('allows a matching approved card as a no-op for incremental runs', () => {
    expect(selectApprovedCards([card({ review_status: 'approved' })], row()).map((entry) => entry.placeId)).toEqual(['Q1']);
  });

  it('rejects statuses other than draft or approved', () => {
    expect(() => selectApprovedCards([card({ review_status: 'stale' })], row()))
      .toThrow('Review sheet line 1: Q1 is stale, expected draft or approved');
  });

  it('fails on reviewed note drift', () => {
    expect(() => selectApprovedCards([card({ note: `${note} Revised.` })], row()))
      .toThrow('Review sheet line 1: Q1 card text no longer matches the reviewed text');
  });

  it('fails on reviewed source drift', () => {
    expect(() => selectApprovedCards([card({ sources: ['https://example.org/changed'] })], row()))
      .toThrow('Review sheet line 1: Q1 sources no longer match the reviewed sources');
  });

  it('replaces card data through a same-directory temporary file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'santa-stop-cards-'));
    const targetPath = join(directory, 'cards.json');
    const records = [card()];
    try {
      await writeFile(targetPath, 'old data');
      await writeCardsAtomically(pathToFileURL(targetPath), records);
      expect(JSON.parse(await readFile(targetPath, 'utf8'))).toEqual(records);
      expect(await readdir(directory)).toEqual(['cards.json']);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
