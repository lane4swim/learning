// TC-190 (plan IU-034, BR-070): the planner uses the most selective index-backed condition among
// deck/tag/note/is/prop:due/flag/nid/cid and otherwise falls back to a primary-store scan.
import { describe, expect, it } from 'vitest';
import type { Notetype } from '../model/types';
import { compileSearch, type SearchCatalog } from './compile';
import { parseSearch } from './parse';
import { choosePlan, indexConditions, type IndexAccess } from './plan';

const basic = {
  id: 10,
  name: 'Basic',
  type: 0,
  flds: [{ name: 'Front', ord: 0 }],
  tmpls: [{ name: 'Card 1', ord: 0 }],
};
const catalog: SearchCatalog = {
  decks: [
    { id: 1, name: 'Default', dyn: 0 },
    { id: 2, name: 'Lang', dyn: 0 },
    { id: 3, name: 'Lang::German', dyn: 0 },
    { id: 4, name: 'Filtered', dyn: 1 },
  ],
  notetypes: [basic as unknown as Notetype],
  tags: ['verb', 'Verb::irregular', 'noun'],
  today: 100,
  nowSeconds: 1_000_000,
  collapseTime: 1200,
  dayStartSeconds: 990_000,
  rated: new Map(),
};

const conditions = (query: string): IndexAccess[] => indexConditions(compileSearch(parseSearch(query), catalog));

describe('TC-190 index conditions', () => {
  it('deck: uses the sched prefix of the deck, its subdecks and the filtered decks', () => {
    const [deck] = conditions('deck:Lang');
    expect(deck).toMatchObject({ condition: 'deck', store: 'cards', index: 'sched', exact: false });
    expect(deck?.ranges).toEqual([
      { lower: [2], upper: [2, []] },
      { lower: [3], upper: [3, []] },
      { lower: [4], upper: [4, []] },
    ]);
  });

  it('tag: uses notes.tags with every stored spelling of the tag and its children', () => {
    expect(conditions('tag:verb')).toEqual([
      {
        condition: 'tag',
        store: 'notes',
        index: 'tags',
        exact: true,
        ranges: [
          { lower: 'verb', upper: 'verb' },
          { lower: 'Verb::irregular', upper: 'Verb::irregular' },
        ],
      },
    ]);
  });

  it('note: uses notes.mid', () => {
    expect(conditions('note:basic')).toEqual([
      { condition: 'note', store: 'notes', index: 'mid', exact: true, ranges: [{ lower: 10, upper: 10 }] },
    ]);
  });

  it('is: and prop:due use cards.queueDue', () => {
    expect(conditions('is:suspended')[0]).toMatchObject({
      index: 'queueDue',
      exact: true,
      ranges: [{ lower: [-1], upper: [-1, []] }],
    });
    expect(conditions('is:due')[0]).toMatchObject({
      index: 'queueDue',
      exact: true,
      ranges: [
        { lower: [1, -Infinity], upper: [1, 1_001_200] },
        { lower: [2, -Infinity], upper: [2, 100] },
        { lower: [3, -Infinity], upper: [3, 100] },
      ],
    });
    expect(conditions('prop:due<=2')[0]).toMatchObject({
      condition: 'prop',
      index: 'queueDue',
      ranges: [
        { lower: [2, -Infinity], upper: [2, 102] },
        { lower: [3, -Infinity], upper: [3, 102] },
      ],
    });
  });

  it('flag: uses cards.flags, including values with higher bits set', () => {
    expect(conditions('flag:3')[0]).toMatchObject({
      index: 'flags',
      exact: false,
      ranges: [{ lower: 3, upper: 3 }, { lower: 8 }],
    });
  });

  it('nid: and cid: use the primary keys', () => {
    expect(conditions('nid:5,6')[0]).toMatchObject({
      store: 'notes',
      index: 'primary',
      ranges: [
        { lower: 5, upper: 5 },
        { lower: 6, upper: 6 },
      ],
    });
    expect(conditions('cid:7')[0]).toMatchObject({ store: 'cards', index: 'primary' });
  });

  it('only required conjuncts count: conditions under or and negation are not used', () => {
    expect(conditions('deck:Lang or tag:verb')).toEqual([]);
    expect(conditions('-deck:Lang')).toEqual([]);
    expect(conditions('dog prop:ivl>3 card:1 added:3')).toEqual([]);
    expect(conditions('dog (deck:Lang tag:noun)').map((c) => c.condition)).toEqual(['deck', 'tag']);
  });
});

describe('TC-190 plan choice', () => {
  const totals = { cards: 1000, notes: 500 };

  it('picks the most selective condition by the fraction of its store', () => {
    const access = conditions('deck:Lang tag:verb flag:3');
    // deck 300/1000 = 0.3, tag 50/500 = 0.1, flag 20/1000 = 0.02 → flag
    expect(choosePlan(access, [300, 50, 20], totals)).toMatchObject({ kind: 'index', access: { condition: 'flag' } });
    // tag wins when it is the rarest
    expect(choosePlan(access, [300, 5, 20], totals)).toMatchObject({ kind: 'index', access: { condition: 'tag' } });
  });

  it('falls back to a primary-store scan without an index-backed condition', () => {
    expect(choosePlan(conditions('dog'), [], totals)).toEqual({ kind: 'scan' });
    expect(choosePlan(conditions(''), [], totals)).toEqual({ kind: 'scan' });
  });

  it('keeps the first of equally selective conditions', () => {
    const access = conditions('is:suspended flag:1');
    expect(choosePlan(access, [10, 10], totals)).toMatchObject({ access: { condition: 'is' } });
  });
});
