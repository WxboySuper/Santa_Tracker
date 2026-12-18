import { describe, expect, it } from 'vitest';
import { parseApprovedRows, selectApprovedCards } from './approve-stop-cards.mjs';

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

describe('stop card approval review parsing', () => {
  it('captures the reviewed card text and source URLs', () => {
    expect(parseApprovedRows(row())).toEqual([{ placeId: 'Q1', note, sources, lineNumber: 1 }]);
  });

  it('reports the line of a passing row with an extra table separator', () => {
    expect(() => parseApprovedRows(`| header |\n${row('Q1', `${note} | extra`)}`))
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

  it('ignores needs-fix rows', () => {
    expect(parseApprovedRows(row('Q1', note, sources.map((url) => `<${url}>`).join('<br>'), 'needs-fix'))).toEqual([]);
  });
});

describe('stop card approval content check', () => {
  it('accepts a row only when note and ordered sources match the JSON card', () => {
    expect(selectApprovedCards([card()], row()).map((entry) => entry.placeId)).toEqual(['Q1']);
  });

  it('fails on reviewed note drift', () => {
    expect(() => selectApprovedCards([card({ note: `${note} Revised.` })], row()))
      .toThrow('Review sheet line 1: Q1 card text no longer matches the reviewed text');
  });

  it('fails on reviewed source drift', () => {
    expect(() => selectApprovedCards([card({ sources: ['https://example.org/changed'] })], row()))
      .toThrow('Review sheet line 1: Q1 sources no longer match the reviewed sources');
  });
});
