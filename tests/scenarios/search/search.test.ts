// TC-100 (FR-097): search syntax table → expected card ids on DS-02. Each row gives the query,
// an independent plain predicate over the records (the expectation) and why. The engine's ids
// must equal the ids of the cards the predicate selects; every row must select at least one card
// and, unless it says otherwise, not all of them.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Card, Note } from '../../../src/domain/model/types';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { searchIds, setSearchEnv } from '../../../src/worker/services/search';
import { DS02_OFFSET, loadDs02, type Ds02 } from './ds02';

interface Row {
  query: string;
  why: string;
  expect: (card: Card, note: Note, x: Ds02) => boolean;
  all?: boolean;
  /** The row selects no card on DS-02 (the reason is in `why`). */
  none?: boolean;
}

const fields = (n: Note): string[] => n.searchText.split('\u001f');
const deckName = (x: Ds02, did: number): string => x.decks.get(did)?.name.toLowerCase() ?? '';
const inDeck = (x: Ds02, c: Card, name: string): boolean =>
  [c.did, c.odid].some((d) => {
    const deck = deckName(x, d);
    return d !== 0 && (deck === name || deck.startsWith(`${name}::`));
  });
const hasTag = (n: Note, tag: string): boolean =>
  n.tags.some((t) => t.toLowerCase() === tag || t.toLowerCase().startsWith(`${tag}::`));
const notetype = (x: Ds02, n: Note): string => x.notetypes.get(n.mid)?.name ?? '';
const template = (x: Ds02, c: Card, n: Note): string =>
  x.notetypes.get(n.mid)?.tmpls.find((t) => t.ord === c.ord)?.name ?? '';
const learnCutoff = (x: Ds02): number => Math.floor(x.nowMs / 1000) + x.config.collapseTime;
const isDue = (c: Card, x: Ds02): boolean =>
  ((c.queue === 2 || c.queue === 3) && c.due <= x.today) || (c.queue === 1 && c.due <= learnCutoff(x));
const rated = new Map<number, Set<number>>();
const ratedSince = (x: Ds02, days: number): Set<number> => {
  let set = rated.get(days);
  if (!set) {
    const cutoffMs = (nextDayStart(x) - days * 86_400) * 1000;
    set = new Set(x.revlog.filter((r) => r.id >= cutoffMs).map((r) => r.cid));
    rated.set(days, set);
  }
  return set;
};
// Start of the scheduler day after today, epoch seconds (rollover hour local time).
function nextDayStart(x: Ds02): number {
  const s = Math.floor(x.nowMs / 1000);
  const day = Math.floor((s - DS02_OFFSET * 60 - x.config.rollover * 3600) / 86_400);
  return (day + 1) * 86_400 + x.config.rollover * 3600 + DS02_OFFSET * 60;
}

const ROWS: Row[] = [
  { query: '', why: 'empty query: every card', expect: () => true, all: true },
  {
    query: 'sch',
    why: 'free text is a substring of any field',
    expect: (_c, n) => fields(n).some((f) => f.includes('sch')),
  },
  { query: 'SCH', why: 'free text ignores case', expect: (_c, n) => fields(n).some((f) => f.includes('sch')) },
  { query: 'b*ng', why: '* matches within one field', expect: (_c, n) => fields(n).some((f) => /b.*ng/.test(f)) },
  { query: 'b_n', why: '_ matches one character', expect: (_c, n) => fields(n).some((f) => /b.n/.test(f)) },
  { query: '"a b"', why: 'quoted text with a space', expect: (_c, n) => fields(n).some((f) => f.includes('a b')) },
  { query: '-sch', why: 'negated text', expect: (_c, n) => !fields(n).some((f) => f.includes('sch')) },
  {
    query: 'sch ei',
    why: 'AND of two terms',
    expect: (_c, n) => n.searchText.includes('sch') && fields(n).some((f) => f.includes('ei')),
  },
  { query: 'zz or sch', why: 'OR', expect: (_c, n) => fields(n).some((f) => f.includes('zz') || f.includes('sch')) },
  {
    query: 'front:b*',
    why: 'field search matches the whole field',
    expect: (_c, n, x) => fieldIs(x, n, 'front', /^b.*$/s),
  },
  { query: 'text:*', why: 'cloze Text field with any content', expect: (_c, n, x) => fieldIs(x, n, 'text', /^.*$/s) },
  { query: 'back:*', why: 'notes with a Back field (not Cloze)', expect: (_c, n, x) => fieldIs(x, n, 'back', /^.*$/s) },
  { query: '"back extra:"', why: 'empty Back Extra field', expect: (_c, n, x) => fieldIs(x, n, 'back extra', /^$/) },
  { query: 'deck:Languages', why: 'deck includes subdecks', expect: (c, _n, x) => inDeck(x, c, 'languages') },
  {
    query: 'deck:languages::german',
    why: 'subdeck path, any case',
    expect: (c, _n, x) => inDeck(x, c, 'languages::german'),
  },
  { query: 'deck:Sci*', why: 'deck wildcard', expect: (c, _n, x) => inDeck(x, c, 'science') },
  { query: '-deck:Languages', why: 'negated deck', expect: (c, _n, x) => !inDeck(x, c, 'languages') },
  { query: 'tag:chapter', why: 'hierarchical tag matches children', expect: (_c, n) => hasTag(n, 'chapter') },
  { query: 'tag:chapter::1', why: 'one child tag', expect: (_c, n) => hasTag(n, 'chapter::1') },
  { query: 'tag:VERB', why: 'tag ignores case', expect: (_c, n) => hasTag(n, 'verb') },
  { query: 'tag:ex*', why: 'tag wildcard', expect: (_c, n) => n.tags.some((t) => /^ex.*$/i.test(t)) },
  { query: '-tag:*', why: 'notes without tags', expect: (_c, n) => n.tags.length === 0 },
  { query: 'note:Cloze', why: 'note type', expect: (_c, n, x) => notetype(x, n) === 'Cloze' },
  {
    query: '"note:Basic (and reversed card)"',
    why: 'quoted note type',
    expect: (_c, n, x) => notetype(x, n) === 'Basic (and reversed card)',
  },
  { query: 'note:basic*', why: 'note type wildcard', expect: (_c, n, x) => notetype(x, n).startsWith('Basic') },
  { query: 'card:2', why: 'card by number (ord 1)', expect: (c) => c.ord === 1 },
  {
    query: 'card:card*',
    why: 'template name wildcard (Card 1, Card 2, not Cloze)',
    expect: (c, n, x) => template(x, c, n).startsWith('Card'),
  },
  { query: '"card:Card 2"', why: 'card by template name', expect: (c, n, x) => template(x, c, n) === 'Card 2' },
  { query: 'is:new', why: 'type new', expect: (c) => c.type === 0 },
  { query: 'is:learn', why: 'learning queues', expect: (c) => c.queue === 1 || c.queue === 3 },
  { query: 'is:review', why: 'review and relearning types', expect: (c) => c.type === 2 || c.type === 3 },
  { query: 'is:due', why: 'due reviews and learning cards', expect: (c, _n, x) => isDue(c, x) },
  { query: 'is:suspended', why: 'queue -1', expect: (c) => c.queue === -1 },
  { query: 'is:buried', why: 'queues -2 and -3', expect: (c) => c.queue === -2 || c.queue === -3 },
  { query: 'flag:0', why: 'no flag', expect: (c) => (c.flags & 7) === 0 },
  { query: 'flag:1', why: 'red flag', expect: (c) => (c.flags & 7) === 1 },
  { query: 'prop:ivl>=30', why: 'interval', expect: (c) => c.ivl >= 30 },
  {
    query: 'prop:due<=0',
    why: 'review due today or overdue',
    expect: (c, _n, x) => (c.queue === 2 || c.queue === 3) && c.due - x.today <= 0,
  },
  {
    query: 'prop:due>5',
    why: 'review due later',
    expect: (c, _n, x) => (c.queue === 2 || c.queue === 3) && c.due - x.today > 5,
  },
  { query: 'prop:reps=0', why: 'never reviewed', expect: (c) => c.reps === 0 },
  { query: 'prop:lapses!=0', why: 'lapsed', expect: (c) => c.lapses !== 0 },
  { query: 'prop:ease<2.5', why: 'ease factor / 1000', expect: (c) => c.type !== 0 && c.factor / 1000 < 2.5 },
  {
    query: 'added:30',
    why: 'DS-02 cards were all added in July 2024: none in the last 30 days',
    expect: (c, _n, x) => c.id >= (nextDayStart(x) - 30 * 86_400) * 1000,
    none: true,
  },
  {
    query: 'added:1000',
    why: 'all cards were added in the last 1000 days',
    expect: (c, _n, x) => c.id >= (nextDayStart(x) - 1000 * 86_400) * 1000,
    all: true,
  },
  { query: 'rated:7', why: 'answered in the last 7 days', expect: (c, _n, x) => ratedSince(x, 7).has(c.id) },
  {
    query: 'deck:Science is:due',
    why: 'index plus filter',
    expect: (c, _n, x) => inDeck(x, c, 'science') && isDue(c, x),
  },
  {
    query: 'tag:verb (is:new or flag:1)',
    why: 'group',
    expect: (c, n) => hasTag(n, 'verb') && (c.type === 0 || (c.flags & 7) === 1),
  },
  {
    query: '-(is:new or is:suspended) deck:Science',
    why: 'negated group',
    expect: (c, _n, x) => !(c.type === 0 || c.queue === -1) && inDeck(x, c, 'science'),
  },
  { query: 'note:Cloze card:3', why: 'third cloze', expect: (c, n, x) => notetype(x, n) === 'Cloze' && c.ord === 2 },
];

function fieldIs(x: Ds02, n: Note, name: string, pattern: RegExp): boolean {
  const ord = x.notetypes.get(n.mid)?.flds.find((f) => f.name.toLowerCase() === name)?.ord;
  return ord !== undefined && pattern.test(fields(n)[ord] ?? '');
}

let x: Ds02;
beforeAll(async () => {
  x = await loadDs02();
  setSearchEnv({ now: () => x.nowMs, timezoneOffset: () => DS02_OFFSET });
}, 60_000);
afterAll(() => {
  setSearchEnv(undefined);
  closeCollectionDb();
});

describe('TC-100 search table on DS-02', () => {
  it.each(ROWS)('$query — $why', async (row) => {
    const expected = x.cards
      .filter((c) => {
        const note = x.notes.get(c.nid);
        return note !== undefined && row.expect(c, note, x);
      })
      .map((c) => c.id)
      .sort((a, b) => a - b);
    if (row.none) expect(expected).toEqual([]);
    else expect(expected.length).toBeGreaterThan(0);
    if (!row.all) expect(expected.length).toBeLessThan(x.cards.length);
    const ids = await searchIds(x.db, row.query, 'cards');
    expect([...ids].sort((a, b) => a - b)).toEqual(expected);
  });

  it('notes mode returns the notes with at least one matching card', async () => {
    const ids = await searchIds(x.db, 'card:2 is:new', 'notes');
    const expected = [...new Set(x.cards.filter((c) => c.ord === 1 && c.type === 0).map((c) => c.nid))];
    expect([...ids].sort((a, b) => a - b)).toEqual(expected.sort((a, b) => a - b));
  });
});
