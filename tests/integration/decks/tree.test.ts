// TC-192 (AC-IU-040-1, FR-025, BR-025): decks.tree returns the "::" tree with the counts of the
// queue builder for every deck. DS-02 (IU-015) is not generated yet; this collection has its
// shape in small: nested decks, three presets with different limits, every card state, a filtered
// deck and a buried sibling.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card, Deck, Preset } from '../../../src/domain/model/types';
import { deckCounts } from '../../../src/domain/scheduler/queue';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { card, deck, filteredDeck, preset } from '../../scenarios/queue/fixtures';
import { caller, freshCollection, NOW, seed, servicesFor } from './helpers';

interface Counts {
  new: number;
  learn: number;
  review: number;
}
interface DeckNode {
  id: number;
  name: string;
  label: string;
  dyn: 0 | 1;
  collapsed: boolean;
  hasCards: boolean;
  counts: Counts;
  children: DeckNode[];
}

const services = servicesFor('recall-decks-tree');
const call = caller(services);
let collection: { decks: Deck[]; presets: Preset[]; cards: Card[] };
let today = 0;

beforeEach(async () => {
  today = await freshCollection(services);
  const decks: Deck[] = [
    deck(1, 'Default', 1),
    deck(10, 'Languages', 2),
    deck(11, 'Languages::German', 2),
    deck(12, 'Languages::German::Verbs', 3),
    deck(13, 'Languages::Spanish', 3),
    deck(20, 'zeta', 1),
    { ...filteredDeck(30, 'Filtered'), collapsed: false },
  ];
  for (const d of decks) {
    d.newToday = [today, 0];
    d.revToday = [today, 0];
  }
  decks[1] = { ...(decks[1] as Deck), collapsed: true };
  const presets = [
    preset(1, { newPerDay: 20 }),
    preset(2, { newPerDay: 4, revPerDay: 3 }),
    preset(3, { newPerDay: 2, buryNew: true }),
  ];
  const nowS = NOW / 1000;
  const cards: Card[] = [];
  let id = 1;
  const add = (did: number, kind: 'new' | 'review' | 'learn' | 'interday', due: number, change: Partial<Card> = {}) => {
    cards.push(card(id, did, kind, due, { nid: id, ...change }));
    id += 1;
  };
  for (let i = 0; i < 6; i += 1) add(12, 'new', i + 1, { nid: 500 + Math.floor(i / 2), ord: i % 2 });
  for (let i = 0; i < 3; i += 1) add(13, 'new', 10 + i);
  for (let i = 0; i < 4; i += 1) add(11, 'review', today - i);
  add(12, 'review', today + 3);
  add(13, 'learn', nowS - 60);
  add(13, 'learn', nowS + 3600);
  add(10, 'interday', today);
  add(20, 'new', 1);
  add(20, 'review', today, { queue: -1 });
  add(30, 'review', today, { odid: 13, odue: today });
  collection = { decks, presets, cards };
  await seed(services, collection);
});

afterEach(() => {
  closeCollectionDb();
});

function flatten(nodes: DeckNode[]): DeckNode[] {
  return nodes.flatMap((n) => [n, ...flatten(n.children)]);
}

describe('TC-192 decks.tree', () => {
  it('builds the tree from "::" names, sorted by name, with labels and collapse state', async () => {
    const tree = await call<DeckNode[]>('decks.tree', { now: NOW });
    const shape = (nodes: DeckNode[]): unknown => nodes.map((n) => ({ label: n.label, children: shape(n.children) }));
    expect(shape(tree)).toEqual([
      { label: 'Default', children: [] },
      { label: 'Filtered', children: [] },
      {
        label: 'Languages',
        children: [
          { label: 'German', children: [{ label: 'Verbs', children: [] }] },
          { label: 'Spanish', children: [] },
        ],
      },
      { label: 'zeta', children: [] },
    ]);
    const byId = new Map(flatten(tree).map((n) => [n.id, n]));
    expect(byId.get(12)?.name).toBe('Languages::German::Verbs');
    expect(byId.get(10)?.collapsed).toBe(true);
    expect(byId.get(30)?.dyn).toBe(1);
  });

  it('gives every deck the counts of the queue builder (BR-025)', async () => {
    const tree = await call<DeckNode[]>('decks.tree', { now: NOW });
    const nodes = flatten(tree);
    expect(nodes).toHaveLength(collection.decks.length);
    for (const node of nodes) {
      const expected = deckCounts({ rootDeckId: node.id, ...collection, today, nowMs: NOW, collapseTime: 1200 });
      expect(node.counts, node.name).toEqual(expected);
    }
    // The limits bite (D-38): Languages has review limit 3; the interday card and two reviews use
    // it up, and new cards also count against it, so no new card is left.
    const byId = new Map(nodes.map((n) => [n.id, n.counts]));
    expect(byId.get(10)).toEqual({ new: 0, learn: 2, review: 2 });
    expect(byId.get(20)).toEqual({ new: 1, learn: 0, review: 0 });
  });

  it('says whether each deck or one of its subdecks holds cards (the welcome card needs "no cards", D-68)', async () => {
    await seed(services, { decks: [deck(40, 'Empty', 1), deck(41, 'Outer', 1), deck(42, 'Outer::Inner', 1)] });
    await seed(services, { cards: [card(900, 42, 'new', 1)] });
    const byId = new Map(flatten(await call<DeckNode[]>('decks.tree', { now: NOW })).map((n) => [n.id, n.hasCards]));
    expect(byId.get(1)).toBe(false);
    expect(byId.get(40)).toBe(false);
    expect(byId.get(12)).toBe(true);
    expect(byId.get(10)).toBe(true);
    expect(byId.get(20)).toBe(true); // a suspended card counts
    expect(byId.get(30)).toBe(true);
    expect(byId.get(41)).toBe(true); // only its subdeck holds a card
    expect(byId.get(42)).toBe(true);
  });

  it('reads the candidate cards of each deck once, not once per ancestor (#61)', async () => {
    const reads = new Map<string, number>();
    const spy = vi.spyOn(IDBIndex.prototype, 'getAll');
    try {
      const tree = await call<DeckNode[]>('decks.tree', { now: NOW });
      for (const node of flatten(tree)) {
        const expected = deckCounts({ rootDeckId: node.id, ...collection, today, nowMs: NOW, collapseTime: 1200 });
        expect(node.counts, node.name).toEqual(expected);
      }
      spy.mock.calls.forEach(([query], i) => {
        const lower: unknown = query instanceof IDBKeyRange ? query.lower : undefined;
        if ((spy.mock.contexts[i] as IDBIndex).name !== 'sched' || !Array.isArray(lower)) return;
        const key = `${String(lower[0])}/${String(lower[1])}`;
        reads.set(key, (reads.get(key) ?? 0) + 1);
      });
    } finally {
      spy.mockRestore();
    }
    // Learning, interday learning and due reviews: one read per deck and queue.
    for (const queue of [1, 2, 3]) {
      for (const d of collection.decks) expect(reads.get(`${String(d.id)}/${String(queue)}`) ?? 0, d.name).toBe(1);
    }
  });

  it('rejects a bad now', async () => {
    await expect(call('decks.tree', { now: 'soon' })).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('decks.overview gives counts, description and preset of one deck', async () => {
    await seed(services, { decks: [{ ...(collection.decks[3] as Deck), desc: '<b>Verbs</b><script>x()</script>' }] });
    const overview = await call('decks.overview', { id: 12, now: NOW });
    expect(overview).toEqual({
      id: 12,
      name: 'Languages::German::Verbs',
      desc: '<b>Verbs</b><script>x()</script>',
      dyn: 0,
      presetId: 3,
      hasCards: true,
      counts: deckCounts({ rootDeckId: 12, ...collection, today, nowMs: NOW, collapseTime: 1200 }),
    });
    await expect(call('decks.overview', { id: 999 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
