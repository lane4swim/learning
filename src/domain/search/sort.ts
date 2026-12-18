// FR-096 sort columns. Keys are arrays compared element-wise (numbers before strings); ties are
// broken by the created order (note id, then template ord) in the same direction.
import type { Card, Note } from '../model/types';

export const SORT_COLUMNS = [
  'sortField',
  'card',
  'deck',
  'due',
  'interval',
  'ease',
  'reviews',
  'lapses',
  'created',
  'modified',
] as const;
export type SortColumn = (typeof SORT_COLUMNS)[number];
export type SortKey = ReadonlyArray<string | number>;

export interface SortContext {
  deckName(did: number): string;
  templateName(mid: number, ord: number): string;
  today: number;
}

/** Due order: learning and review cards by day (intraday learning counts as today), then new cards by position. */
function dueKey(card: Card, today: number): SortKey {
  if (card.type === 0) return [1, card.due];
  if (card.queue === 1) return [0, today];
  return [0, card.due];
}

const lower = (value: string | number): string | number => (typeof value === 'string' ? value.toLowerCase() : value);

function cardColumn(
  column: Exclude<SortColumn, 'sortField' | 'created' | 'modified'>,
  card: Card,
  note: Note,
  ctx: SortContext,
): SortKey {
  switch (column) {
    case 'card':
      return [ctx.templateName(note.mid, card.ord).toLowerCase()];
    case 'deck':
      return [ctx.deckName(card.did).toLowerCase()];
    case 'due':
      return dueKey(card, ctx.today);
    case 'interval':
      return [card.ivl];
    case 'ease':
      return [card.fsrs?.d ?? card.factor / 1000];
    case 'reviews':
      return [card.reps];
    case 'lapses':
      return [card.lapses];
  }
}

/** Sort key of a card row. */
export function cardSortKey(column: SortColumn, card: Card, note: Note, ctx: SortContext): SortKey {
  if (column === 'sortField') return [lower(note.sfld)];
  if (column === 'created') return [];
  if (column === 'modified') return [card.mod];
  return cardColumn(column, card, note, ctx);
}

/** Sort key of a note row; card columns use the note's first matching card (lowest ord). */
export function noteSortKey(column: SortColumn, note: Note, firstCard: Card | undefined, ctx: SortContext): SortKey {
  if (column === 'sortField') return [lower(note.sfld)];
  if (column === 'created') return [];
  if (column === 'modified') return [note.mod];
  return firstCard ? cardColumn(column, firstCard, note, ctx) : [];
}

/** True if the column needs the card records of a note in notes mode. */
export const isCardColumn = (column: SortColumn): boolean =>
  column !== 'sortField' && column !== 'created' && column !== 'modified';

export function compareSortKeys(a: SortKey, b: SortKey): number {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const l = a[i];
    const r = b[i];
    if (l === r) continue;
    if (l === undefined) return -1;
    if (r === undefined) return 1;
    if (typeof l !== typeof r) return typeof l === 'number' ? -1 : 1;
    return l < r ? -1 : 1;
  }
  return 0;
}
