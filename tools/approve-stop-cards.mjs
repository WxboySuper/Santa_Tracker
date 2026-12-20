import { randomUUID } from 'node:crypto';
import { open, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const cardsPath = new URL('../content/stop-cards.json', import.meta.url);
const reviewPath = new URL('../docs/planning/stop-cards-review-2026-12.md', import.meta.url);

function failRow(lineNumber, reason) {
  throw new Error(`Review sheet line ${lineNumber}: ${reason}`);
}

function decodeCardText(value) {
  if (value === '*(no note)*') return null;
  return value.replaceAll('&#124;', '|');
}

function parseSources(value, lineNumber) {
  if (value === '') failRow(lineNumber, 'pass row has no sources');
  const sources = value.split(/<br>/i).map((entry) => entry.trim()).map((entry) => {
    const match = entry.match(/^<(https:\/\/[^<>]+)>$/);
    if (!match) failRow(lineNumber, 'pass row has an invalid Sources cell');
    return match[1];
  });
  return sources;
}

/** Parse passing review rows, retaining the reviewed text and sources for drift checks. */
export function parseApprovedRows(review) {
  return reviewLines(review).flatMap(({ line, lineNumber }) => {
    const row = parseApprovedLine(line, lineNumber);
    return row ? [row] : [];
  });
}

function isFenceDelimiter(line) {
  return /^\s*```/.test(line);
}

function reviewLines(review) {
  let inCodeBlock = false;
  let fenceLineNumber = null;
  const lines = review.split(/\r?\n/).flatMap((line, index) => {
    if (isFenceDelimiter(line)) {
      inCodeBlock = !inCodeBlock;
      fenceLineNumber = inCodeBlock ? index + 1 : null;
      return [];
    }
    return inCodeBlock ? [] : [{ line, lineNumber: index + 1 }];
  });
  if (inCodeBlock) failRow(fenceLineNumber, 'unterminated code fence');
  return lines;
}

function rowCells(line) {
  const cells = line.split('|');
  if (cells[0].trim() === '') cells.shift();
  if (cells.at(-1)?.trim() === '') cells.pop();
  return cells;
}

function parseApprovedLine(line, lineNumber) {
  const cells = approvedCells(line, lineNumber);
  if (!cells) return null;

  const placeId = cells[0].trim().match(/^`([^`]+)`$/)?.[1];
  if (!placeId) failRow(lineNumber, 'pass row has an invalid stop ID cell');
  const note = decodeCardText(cells[2].trim());
  if (note === null) failRow(lineNumber, 'pass row has no note');
  const sources = parseSources(cells[3].trim(), lineNumber);
  return { placeId, note, sources, lineNumber };
}

function approvedCells(line, lineNumber) {
  if (!line.includes('|')) return null;
  const cells = rowCells(line);
  const verdict = cells.at(-1)?.trim().toLowerCase() ?? '';
  if (isIgnoredReviewLine(cells, verdict)) return null;
  if (verdict !== 'pass') {
    if (!isDecisionRow(cells, verdict)) return null;
    failRow(lineNumber, `unrecognized verdict "${verdict}"; expected "pass" or "needs-fix"`);
  }

  validateRowBorders(line, lineNumber);
  if (cells.length !== 5) failRow(lineNumber, 'pass row has an invalid table layout');
  return cells;
}

function isIgnoredReviewLine(cells, verdict) {
  return isNeedsFixVerdict(verdict) || isTableHeader(cells) || isTableSeparator(cells);
}

function isDecisionRow(cells, verdict) {
  return normalizeVerdict(verdict).startsWith('pass') || isStopIdCell(cells[0]);
}

function normalizeVerdict(verdict) {
  return verdict.replaceAll('*', '').replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '').trim();
}

function isStopIdCell(cell = '') {
  const value = cell.trim().replace(/^`|`$/g, '');
  return /^Q\d+$/i.test(value) || /^[a-z]{2,4}-\d+$/i.test(value);
}

function isNeedsFixVerdict(verdict) {
  return /^needs-fix(?:$|:|\s)/.test(normalizeVerdict(verdict));
}

function isTableHeader(cells) {
  return cells[0]?.trim().toLowerCase() === 'stop id';
}

function isTableSeparator(cells) {
  return cells.every((cell) => /^-+$/.test(cell.trim()));
}

function validateRowBorders(line, lineNumber, rowKind = 'pass row') {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|')) failRow(lineNumber, `${rowKind} has an invalid table layout`);
  if (!trimmed.endsWith('|')) failRow(lineNumber, `${rowKind} has an invalid table layout`);
}

function isReviewableStatus(status) {
  return ['draft', 'approved', 'stale'].includes(status);
}

function isPendingApprovalStatus(status, approveStale) {
  return status === 'draft' || (approveStale && status === 'stale');
}

function validateReviewedCard(row, card, approveStale) {
  if (!card) failRow(row.lineNumber, `unknown stop ID ${row.placeId}`);
  if (!isReviewableStatus(card.review_status)) {
    failRow(row.lineNumber, `${row.placeId} is ${card.review_status}, expected draft, approved, or stale`);
  }
  if (card.review_status === 'stale' && !approveStale) return;
  if (card.note !== row.note) failRow(row.lineNumber, `${row.placeId} card text no longer matches the reviewed text`);
  if (JSON.stringify(card.sources) !== JSON.stringify(row.sources)) {
    failRow(row.lineNumber, `${row.placeId} sources no longer match the reviewed sources`);
  }
}

function parseNeedsFixLine(line, lineNumber) {
  if (!line.includes('|')) return null;
  const cells = rowCells(line);
  const verdict = cells.at(-1)?.trim().toLowerCase() ?? '';
  if (!isNeedsFixVerdict(verdict)) return null;
  if (isTableHeader(cells)) return null;
  if (isTableSeparator(cells)) return null;

  validateRowBorders(line, lineNumber, 'needs-fix row');
  if (cells.length !== 5) failRow(lineNumber, 'needs-fix row has an invalid table layout');
  const placeId = cells[0].trim().match(/^`([^`]+)`$/)?.[1];
  if (!placeId) failRow(lineNumber, 'needs-fix row has an invalid stop ID cell');
  return { placeId, lineNumber };
}

function validateNeedsFixDecision(row, byId, approvedIds) {
  const card = byId.get(row.placeId);
  if (!card) failRow(row.lineNumber, `unknown stop ID ${row.placeId}`);
  if (approvedIds.has(row.placeId)) {
    failRow(row.lineNumber, `${row.placeId} has conflicting pass and needs-fix rows`);
  }
  if (card.review_status === 'approved') {
    failRow(row.lineNumber, `${row.placeId} is already approved but its review row is needs-fix`);
  }
}

/** Block a rerun when the sheet withdraws a prior approval. */
function rejectApprovedNeedsFixRows(cards, review) {
  const byId = new Map(cards.map((card) => [card.place_id, card]));
  const approvedIds = new Set(parseApprovedRows(review).map((row) => row.placeId));
  const rows = reviewLines(review).flatMap(({ line, lineNumber }) => {
    const row = parseNeedsFixLine(line, lineNumber);
    return row ? [row] : [];
  });
  rows.forEach((row) => validateNeedsFixDecision(row, byId, approvedIds));
}

/** Check every passing row against the exact card content currently in the JSON file. */
export function selectApprovedCards(cards, review, { approveStale = false } = {}) {
  const byId = new Map();
  cards.forEach((card) => {
    if (byId.has(card.place_id)) {
      throw new Error(`Stop card data contains duplicate stop ID ${card.place_id}`);
    }
    byId.set(card.place_id, card);
  });

  rejectApprovedNeedsFixRows(cards, review);
  const rows = parseApprovedRows(review);
  const ids = rows.map((row) => row.placeId);
  if (new Set(ids).size !== ids.length) throw new Error('Review sheet contains duplicate stop IDs');
  const passingIds = new Set(ids);
  cards.forEach((card) => {
    if (card.review_status === 'approved' && !passingIds.has(card.place_id)) {
      throw new Error(`Approved stop ID ${card.place_id} is missing a pass row in the review sheet`);
    }
  });

  rows.forEach((row) => validateReviewedCard(row, byId.get(row.placeId), approveStale));
  return rows;
}

/** Replace card data through a same-directory temporary file so an interrupted write cannot truncate it. */
export async function writeCardsAtomically(target, cards, expectedContent = null) {
  const requestedUrl = target instanceof URL ? target : pathToFileURL(resolve(target));
  const targetUrl = pathToFileURL(await realpath(fileURLToPath(requestedUrl)));
  const targetPath = fileURLToPath(targetUrl);
  const lock = pathToFileURL(resolve(dirname(targetPath), `.${basename(targetPath)}.approval.lock`));
  return withApprovalLock(lock, () => replaceCardsAtomically(targetUrl, cards, expectedContent));
}

async function withApprovalLock(lock, action) {
  let locked = false;
  let failure = null;
  let actionCompleted = false;
  try {
    await writeFile(lock, `${process.pid}\n`, { flag: 'wx' });
    locked = true;
    await action();
    actionCompleted = true;
  } catch (error) {
    failure = approvalLockError(error, lock, locked);
    throw failure;
  } finally {
    if (locked) await releaseApprovalLock(lock, failure, actionCompleted);
  }
}

function approvalLockError(error, lock, locked) {
  if (error.code !== 'EEXIST' || locked) return error;
  return new Error(`Another stop card approval is in progress (${fileURLToPath(lock)}); verify no approval process is active, then remove the lock to recover`, { cause: error });
}

async function releaseApprovalLock(lock, failure, actionCompleted) {
  try {
    await removeApprovalArtifact(lock, 'lock');
  } catch (cleanupError) {
    if (failure) throw new Error(`${failure.message}; approval lock cleanup also failed: ${cleanupError.message}`, { cause: failure });
    if (actionCompleted) throw new Error(`Card data was written successfully, but approval lock cleanup failed: ${cleanupError.message}`, { cause: cleanupError });
    throw cleanupError;
  }
}

async function replaceCardsAtomically(targetUrl, cards, expectedContent) {
  const temp = new URL(`.stop-cards.${randomUUID()}.tmp`, targetUrl);
  try {
    await writeAndSyncCards(temp, cards);
    await verifyCardSnapshot(targetUrl, expectedContent);
    await rename(temp, targetUrl);
  } catch (error) {
    try {
      await removeApprovalArtifact(temp, 'temporary file');
    } catch (cleanupError) {
      throw new Error(`${error.message}; temporary-file cleanup also failed: ${cleanupError.message}`, { cause: error });
    }
    throw error;
  }
}

async function removeApprovalArtifact(file, description) {
  try {
    await rm(file, { force: true });
  } catch (error) {
    throw new Error(`Could not remove approval ${description} ${fileURLToPath(file)}; check that no approval run is active and remove it manually`, { cause: error });
  }
}

async function writeAndSyncCards(temp, cards) {
  const tempFile = await open(temp, 'wx');
  try {
    await tempFile.writeFile(`${JSON.stringify(cards, null, 2)}\n`);
    await tempFile.sync();
  } finally {
    await tempFile.close();
  }
}

async function verifyCardSnapshot(targetUrl, expectedContent) {
  if (expectedContent === null) return;
  if (await readFile(targetUrl, 'utf8') !== expectedContent) {
    throw new Error('Stop card data changed during approval; refusing to overwrite it');
  }
}

function planApprovalChanges(cards, rows, approveStale) {
  const approvedIds = new Set(rows.map((row) => row.placeId));
  const statusById = new Map(cards.map((card) => [card.place_id, card.review_status]));
  const updatedCards = cards.map((card) => approvedIds.has(card.place_id)
    && isPendingApprovalStatus(card.review_status, approveStale) ? { ...card, review_status: 'approved' }
    : card);
  const pendingRows = rows.filter((row) => isPendingApprovalStatus(statusById.get(row.placeId), approveStale));
  const alreadyApproved = rows.filter((row) => statusById.get(row.placeId) === 'approved').length;
  const staleRows = rows.filter((row) => statusById.get(row.placeId) === 'stale');
  return { updatedCards, pendingRows, alreadyApproved, staleRows };
}

export async function runApproval({ apply = false, approveStale = false, cardsFile = cardsPath, reviewFile = reviewPath } = {}) {
  const resolvedCardsUrl = cardsFile instanceof URL ? cardsFile : pathToFileURL(resolve(cardsFile));
  const originalCards = await readFile(resolvedCardsUrl, 'utf8');
  const cards = JSON.parse(originalCards);
  const reviewUrl = reviewFile instanceof URL ? reviewFile : pathToFileURL(resolve(reviewFile));
  const resolvedReviewUrl = pathToFileURL(await realpath(fileURLToPath(reviewUrl)));
  const resolvedReviewPath = fileURLToPath(resolvedReviewUrl);
  const review = await readFile(resolvedReviewUrl, 'utf8');
  const rows = selectApprovedCards(cards, review, { approveStale });
  const plan = planApprovalChanges(cards, rows, approveStale);

  await applyApprovalPlan(resolvedCardsUrl, plan, originalCards, apply);
  printApprovalSummary(resolvedReviewPath, plan, apply, approveStale);
}

function printApprovalSummary(reviewPathValue, plan, apply, approveStale) {
  const pending = plan.pendingRows.length;
  process.stdout.write(`Review sheet: ${reviewPathValue}\n`);
  process.stdout.write(`${apply ? 'Applying' : 'Would approve'} ${pending} reviewable cards; ${plan.alreadyApproved} already approved.\n`);
  process.stdout.write(`Pending IDs: ${plan.pendingRows.map((row) => row.placeId).join(', ') || '(none)'}\n`);
  if (plan.staleRows.length > 0) {
    const prefix = approveStale
      ? `${apply ? 'Stale IDs approved' : 'Stale IDs to approve'} after explicit re-review`
      : 'Stale IDs (need re-review)';
    process.stdout.write(`${prefix}: ${plan.staleRows.map((row) => row.placeId).join(', ')}\n`);
  }
  if (!apply) process.stdout.write('Preview only. Add --apply after the owner approves this exact review sheet.\n');
}

async function applyApprovalPlan(cardsUrl, plan, originalCards, apply) {
  const pending = plan.pendingRows.length;
  if (apply && pending > 0) await writeCardsAtomically(cardsUrl, plan.updatedCards, originalCards);
}

async function runCli(args) {
  try {
    await runApproval(parseApprovalArguments(args));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Stop card approval failed: ${message}\n`);
    process.exitCode = 1;
  }
}

function parseReviewPathArgument(args) {
  const optionIndex = args.indexOf('--review-sheet');
  if (optionIndex < 0) return { path: reviewPath, valueIndex: -1 };
  const path = args[optionIndex + 1];
  if (!path || path.startsWith('--')) throw new Error('--review-sheet requires a file path');
  return { path, valueIndex: optionIndex + 1 };
}

function rejectUnknownArguments(args, reviewPathValueIndex) {
  const knownFlags = new Set(['--apply', '--approve-stale', '--review-sheet']);
  const unknown = args.find((argument, index) => !knownFlags.has(argument) && index !== reviewPathValueIndex);
  if (unknown) throw new Error(`Unknown argument "${unknown}"`);
}

function parseApprovalArguments(args) {
  const review = parseReviewPathArgument(args);
  rejectUnknownArguments(args, review.valueIndex);
  return {
    apply: args.includes('--apply'),
    approveStale: args.includes('--approve-stale'),
    reviewFile: review.path,
  };
}

const entryPath = process.argv[1] ? resolve(process.argv[1]) : '';
const realEntryPath = entryPath ? await realpath(entryPath).catch(() => entryPath) : '';
if (realEntryPath && pathToFileURL(realEntryPath).href === import.meta.url) {
  await runCli(process.argv.slice(2));
}
