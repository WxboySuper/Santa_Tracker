import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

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
  const sources = value.split('<br>').map((entry) => {
    const match = entry.match(/^<(https:\/\/[^<>]+)>$/);
    if (!match) failRow(lineNumber, 'pass row has an invalid Sources cell');
    return match[1];
  });
  if (sources.length === 0) failRow(lineNumber, 'pass row has no sources');
  return sources;
}

/** Parse passing review rows, retaining the reviewed text and sources for drift checks. */
export function parseApprovedRows(review) {
  const approvedRows = [];
  for (const [index, line] of review.split(/\r?\n/).entries()) {
    if (!line.includes('|')) continue;
    const lineNumber = index + 1;
    const cells = line.split('|');
    const dataCells = cells.slice(line.startsWith('|') ? 1 : 0);
    if (dataCells.at(-1)?.trim() === '') dataCells.pop();
    const verdict = dataCells.at(-1)?.trim().toLowerCase() ?? '';
    if (!verdict.startsWith('pass')) continue;

    if (!line.startsWith('|') || !line.endsWith('|') || dataCells.length !== 5) {
      failRow(lineNumber, 'pass row has an invalid table layout');
    }
    const placeId = dataCells[0].trim().match(/^`([^`]+)`$/)?.[1];
    if (!placeId) failRow(lineNumber, 'pass row has an invalid stop ID cell');
    const note = decodeCardText(dataCells[2].trim());
    const sources = parseSources(dataCells[3].trim(), lineNumber);
    approvedRows.push({ placeId, note, sources, lineNumber });
  }
  return approvedRows;
}

/** Check every passing row against the exact card content currently in the JSON file. */
export function selectApprovedCards(cards, review) {
  const rows = parseApprovedRows(review);
  if (rows.length === 0) throw new Error('Review sheet contains no passing cards');
  const ids = rows.map((row) => row.placeId);
  if (new Set(ids).size !== ids.length) throw new Error('Review sheet contains duplicate stop IDs');

  const byId = new Map(cards.map((card) => [card.place_id, card]));
  for (const row of rows) {
    const card = byId.get(row.placeId);
    if (!card) failRow(row.lineNumber, `unknown stop ID ${row.placeId}`);
    if (card.review_status !== 'draft') {
      failRow(row.lineNumber, `${row.placeId} is ${card.review_status}, expected draft`);
    }
    if (card.note !== row.note) failRow(row.lineNumber, `${row.placeId} card text no longer matches the reviewed text`);
    if (JSON.stringify(card.sources) !== JSON.stringify(row.sources)) {
      failRow(row.lineNumber, `${row.placeId} sources no longer match the reviewed sources`);
    }
  }
  return rows;
}

export async function runApproval({ apply = false } = {}) {
  const cards = JSON.parse(await readFile(cardsPath, 'utf8'));
  const review = await readFile(reviewPath, 'utf8');
  const rows = selectApprovedCards(cards, review);
  const approvedIds = new Set(rows.map((row) => row.placeId));
  const updated = cards.map((card) => approvedIds.has(card.place_id)
    ? { ...card, review_status: 'approved' }
    : card);

  process.stdout.write(`${apply ? 'Applying' : 'Would approve'} ${rows.length} cards: ${[...approvedIds].join(', ')}\n`);
  if (apply) await writeFile(cardsPath, `${JSON.stringify(updated, null, 2)}\n`);
  else process.stdout.write('Preview only. Add --apply after the owner approves this exact review sheet.\n');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await runApproval({ apply: process.argv.includes('--apply') });
}
