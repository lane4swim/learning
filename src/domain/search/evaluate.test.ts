// Unit tests of the three-valued evaluator and the compiled conditions (plan IU-034, BR-070 step 3).
import { describe, expect, it } from 'vitest';
import type { Card, Note, Notetype } from '../model/types';
import { compileSearch, ratedDays, type SearchCatalog } from './compile';
import { evaluate, needsCards } from './evaluate';
import { parseSearch } from './parse';

const basic = {
  id: 10,
  name: 'Basic',
  type: 0,
  flds: [
    { name: 'Front', ord: 0 },
    { name: 'Back', ord: 1 },
  ],
  tmpls: [
    { name: 'Card 1', ord: 0 },
    { name: 'Card 2', ord: 1 },
  ],
} as unknown as Notetype;
const cloze = {
  id: 20,
  name: 'Cloze',
  type: 1,
  flds: [{ name: 'Text', ord: 0 }],
  tmpls: [{ name: 'Cloze', ord: 0 }],
} as unknown as Notetype;
const catalog: SearchCatalog = {
  decks: [
    { id: 1, name: 'Default', dyn: 0 },
    { id: 2, name: 'Lang', dyn: 0 },
    { id: 3, name: 'Lang::German', dyn: 0 },
    { id: 4, name: 'Filtered', dyn: 1 },
  ],
  notetypes: [basic, cloze],
  tags: ['verb', 'Verb::irregular', 'noun'],
  today: 100,
  nowSeconds: 1_000_000,
  collapseTime: 1200,
  dayStartSeconds: 990_000,
  rated: new Map([[1, new Set([7])]]),
};

const note = (over: Partial<Note> = {}): Note => ({
  id: 1,
  guid: 'g',
  mid: 10,
  mod: 0,
  tags: ['Verb::irregular'],
  fields: ['Dög', '<b>a cat</b>'],
  sfld: 'Dög',
  csum: 0,
  searchText: 'dög\u001fa cat',
  ...over,
});
const card = (over: Partial<Card> = {}): Card => ({
  id: 7,
  nid: 1,
  did: 3,
  ord: 0,
  mod: 0,
  type: 2,
  queue: 2,
  due: 99,
  ivl: 10,
  factor: 2500,
  reps: 5,
  lapses: 1,
  left: 0,
  odue: 0,
  odid: 0,
  flags: 9,
  ...over,
});

const run = (query: string, n: Note | undefined, c: Card | undefined) =>
  evaluate(compileSearch(parseSearch(query), catalog), n, c);

describe('evaluate', () => {
  it.each([
    ['dög', true],
    ['DÖG', true],
    ['cat', true],
    ['d*t', false],
    ['a_cat', true],
    ['front:dög', true],
    ['front:dö', false],
    ['f*:a cat', false],
    ['"back:a cat"', true],
    ['missing:x', false],
    ['tag:verb', true],
    ['tag:noun', false],
    ['note:basic', true],
    ['nid:1,2', true],
    ['nid:2', false],
    ['card:1', true],
    ['card:2', false],
    ['"card:Card 1"', true],
    ['card:cloze', false],
    ['deck:lang', true],
    ['deck:nothing', false],
    ['is:review', true],
    ['is:due', true],
    ['is:new', false],
    ['is:learn', false],
    ['is:suspended', false],
    ['is:buried', false],
    ['flag:1', true],
    ['flag:0', false],
    ['prop:ivl>9', true],
    ['prop:ivl<10', false],
    ['prop:ivl=10', true],
    ['prop:ivl!=10', false],
    ['prop:ivl<=10', true],
    ['prop:ivl>=11', false],
    ['prop:due=-1', true],
    ['prop:due<0', true],
    ['prop:due>0', false],
    ['prop:due>=-1', true],
    ['prop:due!=0', true],
    ['prop:reps=5', true],
    ['prop:lapses>1', false],
    ['prop:ease=2.5', true],
    ['added:1', false],
    ['rated:1', true],
    ['cid:7', true],
    ['cid:8', false],
    ['dog or cat', true],
    ['-cat', false],
    ['-(cat -cat)', true],
    ['', true],
  ] as const)('%s → %s', (query, expected) => {
    expect(run(query, note(), card())).toBe(expected);
  });

  it('is undecided without the record a condition needs', () => {
    expect(run('dög', undefined, card())).toBeUndefined();
    expect(run('is:review', note(), undefined)).toBeUndefined();
    expect(run('"card:Card 1"', note(), undefined)).toBeUndefined();
    expect(run('is:review dög', note(), undefined)).toBeUndefined();
    expect(run('is:review -cat', note(), undefined)).toBe(false);
    expect(run('is:review or dög', note(), undefined)).toBe(true);
    expect(run('is:review or cat2', note(), undefined)).toBeUndefined();
    expect(run('-is:review', note(), undefined)).toBeUndefined();
  });

  it('matches cards in filtered decks by their original deck and learning cards by the cutoff', () => {
    expect(run('deck:lang', note(), card({ did: 4, odid: 3 }))).toBe(true);
    expect(run('is:due', note(), card({ queue: 1, due: 1_001_200 }))).toBe(true);
    expect(run('is:due', note(), card({ queue: 1, due: 1_001_201 }))).toBe(false);
    expect(run('is:due', note(), card({ queue: 3, due: 101 }))).toBe(false);
    expect(run('prop:ease<1', note(), card({ type: 0, factor: 0 }))).toBe(false);
    expect(run('is:buried', note(), card({ queue: -3 }))).toBe(true);
    expect(run('rated:2', note(), card())).toBe(false);
    expect(run('added:2', note(), card({ id: 989_000_000 + 1 }))).toBe(true);
  });

  it('matches every card of a cloze note type by its template name', () => {
    const clozeNote = note({ mid: 20, searchText: 'x' });
    expect(run('card:cloze', clozeNote, card({ ord: 3 }))).toBe(true);
    expect(run('"card:Card 1"', clozeNote, card())).toBe(false);
  });

  it('knows whether a query needs cards and which rated: days it reads', () => {
    expect(needsCards(compileSearch(parseSearch('dög -tag:x'), catalog))).toBe(false);
    expect(needsCards(compileSearch(parseSearch('dög (-is:new or x)'), catalog))).toBe(true);
    expect(needsCards(compileSearch(parseSearch('"card:Card 1"'), catalog))).toBe(true);
    expect(ratedDays(parseSearch('rated:1 (rated:3 or -rated:1)'))).toEqual([1, 3]);
    expect(ratedDays(parseSearch('dög'))).toEqual([]);
  });

  it('uses only filtered decks that can hold the deck’s cards', () => {
    const none = compileSearch(parseSearch('deck:nothing'), catalog);
    expect(none.kind === 'card' && none.index?.ranges).toEqual([]);
  });

  it('builds open and closed due ranges per comparison', () => {
    const ranges = (q: string) => {
      const node = compileSearch(parseSearch(q), catalog);
      return node.kind === 'card' ? node.index?.ranges[0] : undefined;
    };
    expect(ranges('prop:due<1')).toEqual({ lower: [2, -Infinity], upper: [2, 101], upperOpen: true });
    expect(ranges('prop:due>1')).toEqual({ lower: [2, 101], upper: [2, Infinity], lowerOpen: true });
    expect(ranges('prop:due>=1')).toEqual({ lower: [2, 101], upper: [2, Infinity] });
    expect(ranges('prop:due=1')).toEqual({ lower: [2, 101], upper: [2, 101] });
    expect(ranges('prop:due!=1')).toEqual({ lower: [2], upper: [2, []] });
  });
});
