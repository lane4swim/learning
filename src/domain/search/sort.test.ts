// Unit tests of the FR-096 sort keys (plan IU-034).
import { describe, expect, it } from 'vitest';
import type { Card, Note } from '../model/types';
import { cardSortKey, compareSortKeys, isCardColumn, noteSortKey, SORT_COLUMNS, type SortContext } from './sort';

const ctx: SortContext = { deckName: () => 'Lang', templateName: () => 'Card 1', today: 50 };
const note = { id: 1, mid: 2, sfld: 'Hund', mod: 9 } as Note;
const card = {
  id: 3,
  ord: 0,
  did: 4,
  type: 2,
  queue: 2,
  due: 60,
  ivl: 5,
  factor: 2300,
  reps: 4,
  lapses: 1,
  mod: 8,
} as Card;

describe('sort keys', () => {
  it('gives a key for every column', () => {
    expect(SORT_COLUMNS.map((c) => cardSortKey(c, card, note, ctx))).toEqual([
      ['hund'],
      ['card 1'],
      ['lang'],
      [0, 60],
      [5],
      [2.3],
      [4],
      [1],
      [],
      [8],
    ]);
  });

  it('orders due: learning today, reviews by day, new cards last by position', () => {
    expect(cardSortKey('due', { ...card, queue: 1, due: 9_999_999 }, note, ctx)).toEqual([0, 50]);
    expect(cardSortKey('due', { ...card, type: 0, queue: 0, due: 3 }, note, ctx)).toEqual([1, 3]);
    expect(cardSortKey('ease', { ...card, fsrs: { s: 1, d: 6.5 } }, note, ctx)).toEqual([6.5]);
    expect(cardSortKey('sortField', card, { ...note, sfld: 12 }, ctx)).toEqual([12]);
  });

  it('notes use the note for note columns and the first matching card for card columns', () => {
    expect(noteSortKey('sortField', note, undefined, ctx)).toEqual(['hund']);
    expect(noteSortKey('created', note, card, ctx)).toEqual([]);
    expect(noteSortKey('modified', note, card, ctx)).toEqual([9]);
    expect(noteSortKey('interval', note, card, ctx)).toEqual([5]);
    expect(noteSortKey('interval', note, undefined, ctx)).toEqual([]);
    expect(SORT_COLUMNS.filter(isCardColumn)).toEqual(['card', 'deck', 'due', 'interval', 'ease', 'reviews', 'lapses']);
  });

  it('compares element-wise, shorter first, numbers before strings', () => {
    expect(compareSortKeys([1, 2], [1, 2])).toBe(0);
    expect(compareSortKeys([1], [1, 2])).toBe(-1);
    expect(compareSortKeys([1, 2], [1])).toBe(1);
    expect(compareSortKeys([2], ['a'])).toBe(-1);
    expect(compareSortKeys(['a'], [2])).toBe(1);
    expect(compareSortKeys(['a'], ['b'])).toBe(-1);
    expect(compareSortKeys([3], [2])).toBe(1);
  });
});
