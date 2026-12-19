import { describe, expect, it, vi } from 'vitest';
import { copyFile, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseApprovedRows, selectApprovedCards, writeCardsAtomically } from './approve-stop-cards.mjs';

const sources = ['https://example.org/place', 'https://example.org/topic'];
const note = 'This town holds a winter market each December, drawing visitors to its old central square.';
const row = (id = 'Q1', text = note, urls = sources.map((url) => `<${url}>`).join('<br>'), verdict = 'pass') =>
  `| \`${id}\` | Example town | ${text} | ${urls} | ${verdict} |`;
const reviewSheet = (...rows) => [
  '| Stop ID | Name | Card text | Sources | Verdict |',
  '| --- | --- | --- | --- | --- |',
  ...rows,
].join('\n');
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

function skipUnavailableSymlink(error, context, platform = process.platform) {
  if (platform !== 'win32' || error.code !== 'EPERM') throw error;
  context.skip('Windows symlink privilege is unavailable; symlink behavior was not tested.');
  return true;
}

async function createApprovalFixture(prefix, cards, review, reviewFileName = 'stop-cards-review-2026-12.md') {
  const directory = await realpath(await mkdtemp(join(tmpdir(), `santa-stop-card-${prefix}-`)));
  const scriptPath = join(directory, 'tools', 'approve-stop-cards.mjs');
  const cardsPath = join(directory, 'content', 'stop-cards.json');
  const reviewPath = join(directory, 'docs', 'planning', reviewFileName);
  await Promise.all([
    mkdir(join(directory, 'tools'), { recursive: true }),
    mkdir(join(directory, 'content'), { recursive: true }),
    mkdir(join(directory, 'docs', 'planning'), { recursive: true }),
  ]);
  await copyFile(new URL('./approve-stop-cards.mjs', import.meta.url), scriptPath);
  await writeFile(cardsPath, `${JSON.stringify(cards)}\n`);
  await writeFile(reviewPath, review);
  return { directory, scriptPath, cardsPath, reviewPath };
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

  it('reports an empty sources cell as no sources', () => {
    expect(() => parseApprovedRows(row('Q1', note, '')))
      .toThrow('Review sheet line 1: pass row has no sources');
  });

  it('trims whitespace around source separators', () => {
    const sourceCell = sources.map((url) => `<${url}>`).join(' <br> ');
    expect(parseApprovedRows(row('Q1', note, sourceCell))[0].sources).toEqual(sources);
  });

  it('rejects nonempty unrecognized verdicts instead of dropping them', () => {
    for (const verdict of ['pending', 'needs fix', 'n/a']) {
      expect(() => parseApprovedRows(row('Q1', note, sources.map((url) => `<${url}>`).join('<br>'), verdict)))
        .toThrow(`Review sheet line 1: unrecognized verdict "${verdict}"`);
    }
  });

  it('ignores needs-fix rows', () => {
    expect(parseApprovedRows(row('Q1', note, sources.map((url) => `<${url}>`).join('<br>'), 'needs-fix'))).toEqual([]);
    expect(parseApprovedRows(row('Q1', note, sources.map((url) => `<${url}>`).join('<br>'), 'needs-fix: add evidence'))).toEqual([]);
  });

  it('recognizes decorated needs-fix verdicts for approved-card withdrawals', () => {
    for (const verdict of ['**needs-fix**', '✅ needs-fix', 'needs-fix ⚠️', 'needs-fix (see note)']) {
      const review = reviewSheet(row('Q1', note, sources.map((url) => `<${url}>`).join('<br>'), verdict));
      expect(() => selectApprovedCards([card({ review_status: 'approved' })], review))
        .toThrow('Q1 is already approved but its review row is needs-fix');
    }
  });

  it('ignores needs-fix examples inside fenced code blocks', () => {
    const review = `${reviewSheet(row())}\n\n\`\`\`md\n${row('Q999', note, undefined, 'needs-fix')}\n\`\`\``;
    expect(selectApprovedCards([card()], review).map((entry) => entry.placeId)).toEqual(['Q1']);
  });

  it('skips unrelated Markdown tables and prose with pipes', () => {
    const unrelated = ['| A | B |', '| :--- | --- |', '| example | table |', 'Some text | with a separator'].join('\n');
    expect(parseApprovedRows(unrelated)).toEqual([]);
  });

  it('rejects an unterminated fenced example with its opening line number', () => {
    const review = `${reviewSheet(row())}\n\`\`\`md\n${row('Q999', note, undefined, 'pass')}`;
    expect(() => parseApprovedRows(review)).toThrow('Review sheet line 4: unterminated code fence');
  });

  it('accepts whitespace around a valid decision row', () => {
    expect(parseApprovedRows(`  ${row()}  `)).toEqual([{ placeId: 'Q1', note, sources, lineNumber: 1 }]);
  });

  it('requires an exact pass verdict and rejects annotated or unknown verdicts', () => {
    for (const verdict of ['passed', 'pass?', 'pass with caveats', '**Pass**', '✅ pass']) {
      expect(() => parseApprovedRows(row('Q1', note, sources.map((url) => `<${url}>`).join('<br>'), verdict)))
        .toThrow('Review sheet line 1: unrecognized verdict');
    }
  });

  it('reports malformed needs-fix rows as needs-fix rows', () => {
    const malformedRow = row('Q1', note, undefined, 'needs-fix: verify claim').slice(0, -1);
    expect(() => selectApprovedCards([card()], reviewSheet(malformedRow)))
      .toThrow('Review sheet line 3: needs-fix row has an invalid table layout');
  });

  it('returns after marking an unavailable Windows symlink case skipped', () => {
    const context = { skip: vi.fn() };
    expect(skipUnavailableSymlink({ code: 'EPERM' }, context, 'win32')).toBe(true);
    expect(context.skip).toHaveBeenCalledOnce();
  });

  it('skips the table header and separator', () => {
    expect(parseApprovedRows('| Stop ID | Name | Card text | Sources | Verdict |\n| --- | --- | --- | --- | --- |')).toEqual([]);
  });
});

describe('stop card approval content check', () => {
  const secondCard = card({ place_id: 'Q2', note: `${note} A second factual note.` });
  const scenarios = [
    {
      name: 'prints exact pending IDs without changing card statuses',
      prefix: 'preview-ids', cards: [card(), secondCard],
      review: reviewSheet(row(), row('Q2', secondCard.note)), args: [],
      expectedStatus: 0, expectedOutput: 'Pending IDs: Q1, Q2', expectedError: null,
      expectedStatuses: ['draft', 'draft'],
    },
    {
      name: 'uses a selected review sheet and prints its path',
      prefix: 'custom-review', cards: [card()], review: reviewSheet(row()),
      reviewFileName: 'custom-review.md', args: [], expectedStatus: 0,
      expectedOutput: 'Pending IDs: Q1', expectedError: null, expectedStatuses: ['draft'],
    },
    {
      name: 'treats a fully declined sheet as an apply no-op',
      prefix: 'declined', cards: [card()],
      review: reviewSheet(row('Q1', note, undefined, 'needs-fix: verify claim')),
      args: ['--apply'], expectedStatus: 0, expectedOutput: 'Pending IDs: (none)',
      expectedError: null, expectedStatuses: ['draft'], expectedFileUnchanged: true,
    },
    {
      name: 'does not rewrite cards when every pass row is already approved',
      prefix: 'already-approved', cards: [card({ review_status: 'approved' })],
      review: reviewSheet(row()), args: ['--apply'], expectedStatus: 0,
      expectedOutput: 'Applying 0 reviewable cards; 1 already approved.',
      expectedError: null, expectedStatuses: ['approved'], expectedFileUnchanged: true,
    },
    {
      name: 'rejects an approved card missing from the selected sheet',
      prefix: 'missing-approved', cards: [card({ review_status: 'approved' }), secondCard],
      review: reviewSheet(row('Q2', secondCard.note)), args: ['--apply'], expectedStatus: 1,
      expectedError: 'Approved stop ID Q1 is missing a pass row',
      expectedStatuses: ['approved', 'draft'], expectedFileUnchanged: true,
    },
    {
      name: 'rejects unknown command-line arguments',
      prefix: 'unknown-argument', cards: [card()], review: reviewSheet(row()),
      args: ['--aply'], expectedStatus: 1, expectedError: 'Unknown argument "--aply"',
      expectedStatuses: ['draft'], expectedFileUnchanged: true,
    },
    {
      name: 'reports missing review sheets without a stack trace',
      prefix: 'missing-sheet', cards: [card()], review: reviewSheet(row()),
      args: [], useMissingReviewPath: true, expectedStatus: 1,
      expectedError: 'Stop card approval failed: ENOENT',
      expectedStatuses: ['draft'], expectedFileUnchanged: true, expectNoStack: true,
    },
    {
      name: 'blocks stale cards while allowing other rows to be reviewed',
      prefix: 'stale-with-draft', cards: [card({ review_status: 'stale' }), secondCard],
      review: reviewSheet(row(), row('Q2', secondCard.note)), args: ['--apply'], expectedStatus: 0,
      expectedOutput: 'Stale IDs (need re-review): Q1', expectedError: null,
      expectedStatuses: ['stale', 'approved'],
    },
    {
      name: 'does not rewrite a sheet whose only passing row is stale',
      prefix: 'stale-only', cards: [card({ review_status: 'stale' })],
      review: reviewSheet(row()), args: ['--apply'], expectedStatus: 0,
      expectedOutput: 'Stale IDs (need re-review): Q1', expectedError: null,
      expectedStatuses: ['stale'], expectedFileUnchanged: true,
    },
    {
      name: 'approves a stale row only with explicit re-review authorization',
      prefix: 'stale-approved', cards: [card({ review_status: 'stale' })],
      review: reviewSheet(row()), args: ['--approve-stale', '--apply'], expectedStatus: 0,
      expectedOutput: 'Stale IDs approved after explicit re-review: Q1',
      expectedError: null, expectedStatuses: ['approved'],
    },
    {
      name: 'labels stale approvals as planned in preview mode',
      prefix: 'stale-preview', cards: [card({ review_status: 'stale' })],
      review: reviewSheet(row()), args: ['--approve-stale'], expectedStatus: 0,
      expectedOutput: 'Stale IDs to approve after explicit re-review: Q1',
      expectedError: null, expectedStatuses: ['stale'], expectedFileUnchanged: true,
    },
    {
      name: 'aborts when an approved card is changed to needs-fix',
      prefix: 'revocation', cards: [card({ review_status: 'approved' }), secondCard],
      review: reviewSheet(row('Q1', note, undefined, 'needs-fix: verify claim'), row('Q2', secondCard.note)),
      args: ['--apply'], expectedStatus: 1,
      expectedError: 'Q1 is already approved but its review row is needs-fix',
      expectedStatuses: ['approved', 'draft'],
    },
    {
      name: 'aborts when a stop has both pass and needs-fix rows',
      prefix: 'conflict', cards: [card()],
      review: reviewSheet(row('Q1', note, undefined, 'needs-fix: verify claim'), row()),
      args: ['--apply'], expectedStatus: 1,
      expectedError: 'Q1 has conflicting pass and needs-fix rows', expectedStatuses: ['draft'],
    },
    {
      name: 'rejects a needs-fix row with an unknown stop ID',
      prefix: 'unknown', cards: [card(), secondCard],
      review: reviewSheet(row('Q999', note, undefined, 'needs-fix: verify claim'), row('Q2', secondCard.note)),
      args: ['--apply'], expectedStatus: 1, expectedError: 'unknown stop ID Q999',
      expectedStatuses: ['draft', 'draft'],
    },
  ];

  it.each(scenarios)('$name', async ({ prefix, cards, review, reviewFileName, useMissingReviewPath, args, expectedStatus, expectedOutput, expectedError, expectedStatuses, expectedFileUnchanged, expectNoStack }) => {
    const fixture = await createApprovalFixture(prefix, cards, review, reviewFileName);
    try {
      const customReviewPath = useMissingReviewPath ? join(fixture.directory, 'missing-review.md') : fixture.reviewPath;
      const commandArgs = reviewFileName || useMissingReviewPath ? ['--review-sheet', customReviewPath] : [];
      const originalCards = await readFile(fixture.cardsPath, 'utf8');
      const result = spawnSync(process.execPath, [fixture.scriptPath, ...commandArgs, ...args], { encoding: 'utf8' });
      expect(result.status).toBe(expectedStatus);
      if (expectedOutput) expect(result.stdout).toContain(expectedOutput);
      if (reviewFileName) expect(result.stdout).toContain(`Review sheet: ${fixture.reviewPath}`);
      if (expectedError) expect(result.stderr).toContain(expectedError);
      if (expectNoStack) expect(result.stderr).not.toContain('\n    at ');
      expect(JSON.parse(await readFile(fixture.cardsPath, 'utf8')).map((entry) => entry.review_status))
        .toEqual(expectedStatuses);
      if (expectedFileUnchanged) expect(await readFile(fixture.cardsPath, 'utf8')).toBe(originalCards);
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });

  it('runs the CLI when invoked through a symlink', async (context) => {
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
        if (skipUnavailableSymlink(error, context)) return;
      }
      const result = spawnSync(process.execPath, [symlinkPath, '--apply'], { encoding: 'utf8' });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('Applying 1 reviewable cards');
      expect(JSON.parse(await readFile(fixture.cardsPath, 'utf8'))[0].review_status).toBe('approved');
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });

  it('accepts a row only when note and ordered sources match the JSON card', () => {
    expect(selectApprovedCards([card()], row()).map((entry) => entry.placeId)).toEqual(['Q1']);
    const reversedSources = [...sources].reverse().map((url) => `<${url}>`).join('<br>');
    expect(() => selectApprovedCards([card()], row('Q1', note, reversedSources)))
      .toThrow('Review sheet line 1: Q1 sources no longer match the reviewed sources');
  });

  it('rejects duplicate stop IDs in card data', () => {
    expect(() => selectApprovedCards([card(), card({ note: `${note} Unreviewed copy.` })], row()))
      .toThrow('Stop card data contains duplicate stop ID Q1');
  });

  it('rejects conflicting pass and needs-fix rows through the exported selector', () => {
    const review = reviewSheet(row('Q1', note, undefined, 'needs-fix: verify claim'), row());
    expect(() => selectApprovedCards([card()], review))
      .toThrow('Q1 has conflicting pass and needs-fix rows');
  });

  it('allows a matching approved card as a no-op for incremental runs', () => {
    expect(selectApprovedCards([card({ review_status: 'approved' })], row()).map((entry) => entry.placeId)).toEqual(['Q1']);
  });

  it('rejects statuses outside the reviewable set', () => {
    expect(() => selectApprovedCards([card({ review_status: 'archived' })], row()))
      .toThrow('Review sheet line 1: Q1 is archived, expected draft, approved, or stale');
  });

  it('fails on reviewed note drift', () => {
    expect(() => selectApprovedCards([card({ note: `${note} Revised.` })], row()))
      .toThrow('Review sheet line 1: Q1 card text no longer matches the reviewed text');
  });

  it('fails on reviewed source drift', () => {
    expect(() => selectApprovedCards([card({ sources: ['https://example.org/changed'] })], row()))
      .toThrow('Review sheet line 1: Q1 sources no longer match the reviewed sources');
  });

  it('does not let stale card drift block other approvals by default', () => {
    const stale = card({ review_status: 'stale', note: `${note} Recheck this claim.` });
    expect(selectApprovedCards([stale], row()).map((entry) => entry.placeId)).toEqual(['Q1']);
  });

  it('checks stale card text and sources after explicit re-review', () => {
    const stale = card({ review_status: 'stale', note: `${note} Recheck this claim.` });
    expect(() => selectApprovedCards([stale], row(), { approveStale: true }))
      .toThrow('Review sheet line 1: Q1 card text no longer matches the reviewed text');
  });

  it('replaces card data through a same-directory temporary file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'santa-stop-cards-'));
    const targetPath = join(directory, 'cards.json');
    const records = [card()];
    try {
      await writeFile(targetPath, 'old data');
      await writeCardsAtomically(targetPath, records);
      expect(JSON.parse(await readFile(targetPath, 'utf8'))).toEqual(records);
      const approvedRecords = [card({ review_status: 'approved' })];
      await writeCardsAtomically(pathToFileURL(targetPath), approvedRecords);
      expect(JSON.parse(await readFile(targetPath, 'utf8'))).toEqual(approvedRecords);
      expect(await readdir(directory)).toEqual(['cards.json']);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('preserves a symlink card target and replaces its real file', async (context) => {
    const directory = await mkdtemp(join(tmpdir(), 'santa-stop-card-symlink-target-'));
    const targetPath = join(directory, 'cards.json');
    const linkPath = join(directory, 'cards-link.json');
    try {
      await writeFile(targetPath, `${JSON.stringify([card()])}\n`);
      try {
        await symlink(targetPath, linkPath, 'file');
      } catch (error) {
        if (skipUnavailableSymlink(error, context)) return;
      }
      const approvedCards = [card({ review_status: 'approved' })];
      await writeCardsAtomically(linkPath, approvedCards);
      expect(JSON.parse(await readFile(targetPath, 'utf8'))).toEqual(approvedCards);
      expect(await realpath(linkPath)).toBe(await realpath(targetPath));
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('applies approvals to the supplied card file when run programmatically', async () => {
    const fixture = await createApprovalFixture('injected-cards', [card()], reviewSheet(row()));
    const alternateCardsPath = join(fixture.directory, 'content', 'alternate-stop-cards.json');
    try {
      await writeFile(alternateCardsPath, `${JSON.stringify([card()])}\n`);
      const { runApproval: fixtureRunApproval } = await import(pathToFileURL(fixture.scriptPath));
      await fixtureRunApproval({ apply: true, cardsFile: alternateCardsPath, reviewFile: fixture.reviewPath });
      expect(JSON.parse(await readFile(alternateCardsPath, 'utf8'))[0].review_status).toBe('approved');
      expect(JSON.parse(await readFile(fixture.cardsPath, 'utf8'))[0].review_status).toBe('draft');
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });

  it('refuses to write while another approval holds the lock', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'santa-stop-cards-lock-'));
    const targetPath = join(directory, 'cards.json');
    const original = `${JSON.stringify([card()])}\n`;
    try {
      await writeFile(targetPath, original);
      await writeFile(join(directory, '.cards.json.approval.lock'), 'held');
      await expect(writeCardsAtomically(targetPath, [card({ review_status: 'approved' })], original))
        .rejects.toThrow('Another stop card approval is in progress');
      expect(await readFile(targetPath, 'utf8')).toBe(original);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('reports the path of a stale approval lock so it can be recovered safely', async () => {
    const directory = await realpath(await mkdtemp(join(tmpdir(), 'santa-stop-cards-stale-lock-')));
    const targetPath = join(directory, 'cards.json');
    const lockPath = join(directory, '.cards.json.approval.lock');
    try {
      await writeFile(targetPath, `${JSON.stringify([card()])}\n`);
      await writeFile(lockPath, JSON.stringify({ pid: 2147483647 }));
      await expect(writeCardsAtomically(targetPath, [card({ review_status: 'approved' })]))
        .rejects.toThrow(`Another stop card approval is in progress (${lockPath}); verify no approval process is active, then remove the lock to recover`);
      expect(await readFile(lockPath, 'utf8')).toBe(JSON.stringify({ pid: 2147483647 }));
      expect(JSON.parse(await readFile(targetPath, 'utf8'))[0].review_status).toBe('draft');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('does not claim stale cards were approved when the write fails', async () => {
    const fixture = await createApprovalFixture('stale-apply-lock', [card({ review_status: 'stale' })], reviewSheet(row()));
    try {
      await writeFile(join(fixture.directory, 'content', '.stop-cards.json.approval.lock'), 'held');
      const result = spawnSync(process.execPath, [fixture.scriptPath, '--approve-stale', '--apply'], { encoding: 'utf8' });
      expect(result.status).toBe(1);
      expect(result.stdout).not.toContain('Stale IDs approved after explicit re-review');
      expect(result.stderr).toContain('Another stop card approval is in progress');
      expect(JSON.parse(await readFile(fixture.cardsPath, 'utf8'))[0].review_status).toBe('stale');
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });

  it('documents the ignore rules for approval artifacts', async () => {
    const rules = (await readFile(new URL('../.gitignore', import.meta.url), 'utf8')).split(/\r?\n/);
    expect(rules).toContain('/content/.stop-cards.*.tmp');
    expect(rules).toContain(`/content/.${basename('stop-cards.json')}.approval.lock`);
  });

  it('refuses to replace cards changed since the approval snapshot was read', async () => {
    const directory = await realpath(await mkdtemp(join(tmpdir(), 'santa-stop-card-concurrent-edit-')));
    const cardsFile = join(directory, 'stop-cards.json');
    const original = `${JSON.stringify([card()])}\n`;
    const concurrentEdit = `${JSON.stringify([card({ note: `${note} A concurrent edit.` })])}\n`;
    await writeFile(cardsFile, concurrentEdit);
    try {
      await expect(writeCardsAtomically(cardsFile, [card({ review_status: 'approved' })], original))
        .rejects.toThrow('Stop card data changed during approval; refusing to overwrite it');
      expect(await readFile(cardsFile, 'utf8')).toBe(concurrentEdit);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
