import { readFile, writeFile } from 'node:fs/promises';

const cardsPath = new URL('../content/stop-cards.json', import.meta.url);
const reviewPath = new URL('../docs/planning/stop-cards-review-2026-12.md', import.meta.url);
const apply = process.argv.includes('--apply');
const cards = JSON.parse(await readFile(cardsPath, 'utf8'));
const review = await readFile(reviewPath, 'utf8');

// The review sheet is the owner-visible allowlist. Only rows marked `pass` are selected.
const approvedIds = review.split(/\r?\n/).flatMap((line) => {
  const cells = line.split('|');
  if (cells.length !== 7 || cells[5].trim().toLowerCase() !== 'pass') return [];
  const id = cells[1].trim().match(/^`([^`]+)`$/)?.[1];
  return id ? [id] : [];
});
if (new Set(approvedIds).size !== approvedIds.length) throw new Error('Review sheet contains duplicate stop IDs');
if (approvedIds.length === 0) throw new Error('Review sheet contains no passing cards');
const byId = new Map(cards.map((card) => [card.place_id, card]));
for (const id of approvedIds) {
  const card = byId.get(id);
  if (!card) throw new Error(`Review sheet refers to unknown card ${id}`);
  if (card.review_status !== 'draft') throw new Error(`${id} is ${card.review_status}, expected draft`);
}

const preview = cards.map((card) => approvedIds.includes(card.place_id)
  ? { ...card, review_status: 'approved' }
  : card);
process.stdout.write(`${apply ? 'Applying' : 'Would approve'} ${approvedIds.length} cards: ${approvedIds.join(', ')}\n`);
if (apply) await writeFile(cardsPath, `${JSON.stringify(preview, null, 2)}\n`);
else process.stdout.write('Preview only. Add --apply after the owner approves this exact review sheet.\n');
