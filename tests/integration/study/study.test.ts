// Study session service (plan IU-024): TC-159…TC-164 under fake-indexeddb.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyStats, Deck, UndoEntry } from '../../../src/domain/model/types';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { loadDeckTree, type DeckNode } from '../../../src/worker/services/decks';
import { answerCard, showNext, startSession } from '../../../src/worker/services/study';
import { createReader } from '../../../src/worker/store/repo';
import {
  NOON,
  STORES,
  cardOf,
  clock,
  config,
  dayAt,
  deckOn,
  freshCollection,
  getCard,
  note,
  notetype,
  presetWith,
  seed,
  servicesFor,
  snapshot,
} from './helpers';

const services = servicesFor('recall-study');
let today = 0;
let basic = 0;
let reversed = 0;
let cloze = 0;

beforeEach(async () => {
  await freshCollection(services);
  today = await dayAt(services, NOON);
  basic = (await notetype(services, 'Basic')).id;
  reversed = (await notetype(services, 'Basic (and reversed card)')).id;
  cloze = (await notetype(services, 'Cloze')).id;
});
afterEach(() => {
  vi.restoreAllMocks();
  closeCollectionDb();
});

function find(nodes: DeckNode[], id: number): DeckNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const inner = find(node.children, id);
    if (inner) return inner;
  }
  return undefined;
}

/** Lang (30) ⊃ Lang::German (31), preset 2 with every bury option on and leech → suspend. */
async function seedLeechNote(): Promise<void> {
  await seed(services, {
    presets: [
      presetWith(2, { buryNew: true, buryReviews: true, buryInterday: true }, (p) => {
        p.lapse = { ...p.lapse, leechFails: 8, leechAction: 0 };
      }),
    ],
    decks: [deckOn(today, 30, 'Lang', 2), deckOn(today, 31, 'Lang::German', 2)],
    notes: [note(500, reversed, ['Haus', 'house'])],
    cards: [
      // The leech candidate: a review card with 7 lapses, due today.
      cardOf(501, 500, 31, 'review', today, { lapses: 7, ord: 0 }),
      // Its sibling, new.
      cardOf(502, 500, 31, 'new', 1, { ord: 1 }),
    ],
  });
}

describe('TC-159 one answer, one transaction', () => {
  it('writes card, revlog, dailyStats, deck counters, leech tag and undo entry together', async () => {
    await seedLeechNote();
    const time = clock(NOON);
    const start = await startSession(services, 30, time.env);
    expect(start.card?.cardId).toBe(501);

    time.set(NOON + 5000);
    await answerCard(services, { sessionId: start.sessionId, cardId: 501, rating: 1, timeMs: 4200 }, time.env);

    const reader = createReader(await collectionDb(services));
    const answered = await getCard(services, 501);
    expect(answered).toMatchObject({ lapses: 8, reps: 6, queue: -1, mod: Math.floor((NOON + 5000) / 1000) });

    const revlog = await reader.getAll('revlog');
    expect(revlog).toHaveLength(1);
    expect(revlog[0]).toMatchObject({ cid: 501, ease: 1, time: 4200, type: 1, lastIvl: 10 });
    expect(revlog[0]?.id).toBeGreaterThanOrEqual(NOON + 5000);

    const stats: DailyStats[] = await reader.getAll('dailyStats');
    expect(stats).toEqual([expect.objectContaining({ day: today, did: 31, count: 1, timeMs: 4200, again: 1 })]);

    const decks = new Map((await reader.getAll('decks')).map((d: Deck) => [d.id, d] as const));
    for (const id of [30, 31]) {
      expect(decks.get(id)).toMatchObject({ revToday: [today, 1], newToday: [today, 0], timeToday: [today, 4200] });
    }

    expect((await reader.get('notes', 500))?.tags).toEqual(['leech']);
    expect((await getCard(services, 502))?.queue).toBe(-2);

    const undo: UndoEntry[] = await reader.getAll('undo');
    expect(undo).toHaveLength(1);
    const ops = undo[0]?.ops ?? [];
    const keys = ops.map((op) => `${op.store}:${JSON.stringify(op.key)}`).sort();
    expect(keys).toEqual(
      [
        'cards:501',
        'cards:502',
        `dailyStats:[${String(today)},31]`,
        'decks:30',
        'decks:31',
        'notes:500',
        `revlog:${String(revlog[0]?.id)}`,
      ].sort(),
    );
    const before = (store: string, key: unknown) =>
      ops.find((op) => op.store === store && JSON.stringify(op.key) === JSON.stringify(key))?.before;
    expect(before('cards', 501)).toMatchObject({ lapses: 7, queue: 2 });
    expect(before('cards', 502)).toMatchObject({ queue: 0 });
    expect(before('revlog', revlog[0]?.id)).toBeNull();
    expect(before('dailyStats', [today, 31])).toBeNull();
    expect(before('notes', 500)).toMatchObject({ tags: [] });
    expect(before('decks', 31)).toMatchObject({ revToday: [today, 0] });
  });

  it.each(STORES)('writes nothing and returns the error when a write to %s fails', async (store) => {
    await seedLeechNote();
    const time = clock(NOON);
    const start = await startSession(services, 30, time.env);
    const before = await snapshot(services);

    const put = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put')?.value as IDBObjectStore['put'];
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['put']>
    ) {
      if (this.name === store) throw new DOMException(`injected failure in ${store}`, 'UnknownError');
      return Reflect.apply(put, this, args);
    });

    await expect(
      answerCard(services, { sessionId: start.sessionId, cardId: 501, rating: 1, timeMs: 4200 }, time.env),
    ).rejects.toMatchObject({ code: 'INTERNAL' });
    vi.restoreAllMocks();
    expect(await snapshot(services)).toEqual(before);
  });

  it('keeps the last 30 undo entries', async () => {
    const cards = Array.from({ length: 32 }, (_, i) => cardOf(600 + i, 700 + i, 1, 'review', today));
    await seed(services, { cards, notes: cards.map((c) => note(c.nid, basic, [`q${String(c.id)}`, 'a'])) });
    const time = clock(NOON);
    const start = await startSession(services, 1, time.env);
    let shown = start.card?.cardId ?? null;
    for (let i = 0; i < 32 && shown !== null; i += 1) {
      time.set(NOON + (i + 1) * 1000);
      const result = await answerCard(
        services,
        { sessionId: start.sessionId, cardId: shown, rating: 3, timeMs: 1000 },
        time.env,
      );
      shown = result.next?.cardId ?? null;
    }
    const undo: UndoEntry[] = await createReader(await collectionDb(services)).getAll('undo');
    expect(undo).toHaveLength(30);
    expect(undo.map((u) => u.seq)).toEqual(Array.from({ length: 30 }, (_, i) => i + 3));
  });
});

describe('TC-160 study.start', () => {
  it('returns the deck list counts and the first card with interval labels', async () => {
    await seed(services, {
      presets: [presetWith(2, { newPerDay: 2 })],
      decks: [deckOn(today, 30, 'Lang', 2), deckOn(today, 31, 'Lang::German', 2)],
      notes: [1, 2, 3, 4, 5].map((n) => note(n, basic, [`front ${String(n)}`, `back ${String(n)}`])),
      cards: [
        cardOf(11, 1, 30, 'new', 1),
        cardOf(12, 2, 31, 'new', 2),
        cardOf(13, 3, 31, 'new', 3),
        cardOf(14, 4, 31, 'review', today - 1),
        cardOf(15, 5, 30, 'learn', NOON / 1000 - 60),
      ],
    });
    const time = clock(NOON);
    const tree = await loadDeckTree(services, NOON);
    const start = await startSession(services, 30, time.env);

    expect(start.counts).toEqual(find(tree, 30)?.counts);
    expect(start.counts).toEqual({ new: 2, learn: 1, review: 1 });
    expect(start.sessionId).toEqual(expect.any(String));
    // The screen's heading, without a second queue build through decks.overview (#63).
    expect(start.deckName).toBe('Lang');
    expect(start.card).toMatchObject({ cardId: 15, side: 'front' });
    expect(start.card?.html).toContain('front 5');
    // The learning card is on its last step (left 1001): Hard repeats it, Good graduates.
    expect(start.card?.nextIntervals).toEqual(['1m', '10m', '1d', '4d']);
  });

  it('returns no card for an empty deck and NOT_FOUND for a missing one', async () => {
    const time = clock(NOON);
    const start = await startSession(services, 1, time.env);
    expect(start).toMatchObject({ counts: { new: 0, learn: 0, review: 0 }, card: null });
    expect(start.waitUntil).toBeUndefined();
    await expect(startSession(services, 999, time.env)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('TC-161 waiting for learning cards', () => {
  it('answers with next=null and waitUntil, then returns the card once it is due', async () => {
    const due = NOON / 1000 + 180;
    await seed(services, {
      config: { collapseTime: 0 },
      notes: [note(1, basic, ['new one', 'a']), note(2, basic, ['learning one', 'b'])],
      cards: [cardOf(21, 1, 1, 'new', 1), cardOf(22, 2, 1, 'learn', due)],
    });
    const time = clock(NOON);
    const start = await startSession(services, 1, time.env);
    expect(start.card?.cardId).toBe(21);

    time.set(NOON + 2000);
    const answered = await answerCard(
      services,
      { sessionId: start.sessionId, cardId: 21, rating: 3, timeMs: 2000 },
      time.env,
    );
    expect(answered.next).toBeNull();
    expect(answered.waitUntil).toBe(due * 1000);
    expect(answered.counts).toEqual({ new: 0, learn: 0, review: 0 });

    time.set(due * 1000);
    const next = await showNext(services, start.sessionId, time.env);
    expect(next.next?.cardId).toBe(22);
    expect(next.counts).toEqual({ new: 0, learn: 1, review: 0 });
    expect(next.waitUntil).toBeUndefined();
  });

  it('rebuilds an unknown session from the database (worker restart)', async () => {
    await seed(services, {
      notes: [note(1, basic, ['a', 'b']), note(2, basic, ['c', 'd'])],
      cards: [cardOf(31, 1, 1, 'review', today), cardOf(32, 2, 1, 'review', today)],
    });
    const time = clock(NOON);
    const start = await startSession(services, 1, time.env);
    const other = servicesFor('recall-study');
    const result = await answerCard(
      other,
      { sessionId: start.sessionId, cardId: start.card?.cardId ?? 0, rating: 3, timeMs: 1000 },
      time.env,
    );
    expect(result.counts).toEqual({ new: 0, learn: 0, review: 1 });
    expect(result.next?.cardId).not.toBe(start.card?.cardId);
  });
});

describe('TC-162 rollover during a session', () => {
  it('runs the rollover and rebuilds the queue before the next card', async () => {
    const before = Date.UTC(2027, 0, 31, 3, 50);
    const after = Date.UTC(2027, 0, 31, 4, 10);
    const day = await dayAt(services, before);
    expect(await dayAt(services, after)).toBe(day + 1);
    await seed(services, {
      config: { extra: { lastUnburied: day } },
      presets: [presetWith(1, { newPerDay: 2 })],
      decks: [deckOn(day, 1, 'Default', 1)],
      notes: [1, 2, 3].map((n) => note(n, basic, [`n${String(n)}`, 'x'])),
      cards: [
        cardOf(41, 1, 1, 'new', 1),
        cardOf(42, 2, 1, 'new', 2),
        // Buried yesterday (day `day`): returns at the rollover.
        { ...cardOf(43, 3, 1, 'review', day), queue: -2 },
      ],
    });
    const time = clock(before);
    const start = await startSession(services, 1, time.env);
    expect(start.counts).toEqual({ new: 2, learn: 0, review: 0 });
    expect(start.card?.cardId).toBe(41);

    time.set(after);
    const result = await answerCard(
      services,
      { sessionId: start.sessionId, cardId: 41, rating: 4, timeMs: 1 },
      time.env,
    );
    expect((await getCard(services, 43))?.queue).toBe(2);
    expect((await config(services)).extra?.lastUnburied).toBe(day + 1);
    expect(result.counts).toEqual({ new: 1, learn: 0, review: 1 });
    expect(result.next?.cardId).toBe(43);
    const reader = createReader(await collectionDb(services));
    expect((await reader.get('decks', 1))?.newToday).toEqual([day + 1, 1]);
  });

  it('rebuilds on study.next too', async () => {
    const before = Date.UTC(2027, 0, 31, 3, 50);
    const day = await dayAt(services, before);
    await seed(services, {
      config: { extra: { lastUnburied: day } },
      notes: [note(1, basic, ['a', 'b'])],
      cards: [{ ...cardOf(51, 1, 1, 'review', day), queue: -2 }],
    });
    const time = clock(before);
    const start = await startSession(services, 1, time.env);
    expect(start.card).toBeNull();
    time.set(Date.UTC(2027, 0, 31, 4, 1));
    expect((await showNext(services, start.sessionId, time.env)).next?.cardId).toBe(51);
  });
});

describe('TC-163 answer time cap', () => {
  it('stores an answer after 95 s with maxTaken 60 as 60 000 ms', async () => {
    await seed(services, {
      presets: [presetWith(1, {}, (p) => (p.maxTaken = 60))],
      notes: [note(1, basic, ['a', 'b'])],
      cards: [cardOf(61, 1, 1, 'review', today)],
    });
    const time = clock(NOON);
    const start = await startSession(services, 1, time.env);
    time.set(NOON + 95_000);
    await answerCard(services, { sessionId: start.sessionId, cardId: 61, rating: 3, timeMs: 95_000 }, time.env);
    const reader = createReader(await collectionDb(services));
    expect((await reader.getAll('revlog'))[0]?.time).toBe(60_000);
    expect((await reader.get('decks', 1))?.timeToday).toEqual([today, 60_000]);
  });
});

describe('TC-164 sibling burying', () => {
  it('buries siblings in the queues the preset names, for the day', async () => {
    await seed(services, {
      presets: [presetWith(1, { buryNew: true, buryReviews: false, buryInterday: true })],
      notes: [note(1, cloze, ['{{c1::a}} {{c2::b}} {{c3::c}} {{c4::d}} {{c5::e}}'])],
      cards: [
        cardOf(71, 1, 1, 'review', today, { ord: 0 }),
        cardOf(72, 1, 1, 'new', 1, { ord: 1 }),
        cardOf(73, 1, 1, 'review', today, { ord: 2 }),
        cardOf(74, 1, 1, 'interday', today, { ord: 3 }),
        cardOf(75, 1, 1, 'review', today + 3, { ord: 4 }),
      ],
    });
    const time = clock(NOON);
    const start = await startSession(services, 1, time.env);
    // Reviews are not buried by this preset; the new and interday siblings were left out at
    // gather time (D-38) because a sibling is gathered.
    const shown = start.card?.cardId ?? 0;
    expect([71, 73]).toContain(shown);
    const result = await answerCard(
      services,
      { sessionId: start.sessionId, cardId: shown, rating: 3, timeMs: 1 },
      time.env,
    );

    const queues = await Promise.all([71, 72, 73, 74, 75].map(async (id) => (await getCard(services, id))?.queue));
    const sibling = shown === 71 ? 73 : 71;
    expect(queues).toEqual(
      [71, 72, 73, 74, 75].map((id) => (id === shown ? 2 : id === sibling ? 2 : id === 75 ? 2 : -2)),
    );
    expect(result.next?.cardId).toBe(sibling);
    expect(result.counts).toEqual({ new: 0, learn: 0, review: 1 });
  });

  it('leaves siblings alone when the bury options are off', async () => {
    await seed(services, {
      notes: [note(1, reversed, ['a', 'b'])],
      cards: [cardOf(81, 1, 1, 'review', today, { ord: 0 }), cardOf(82, 1, 1, 'new', 1, { ord: 1 })],
    });
    const time = clock(NOON);
    const start = await startSession(services, 1, time.env);
    expect(start.card?.cardId).toBe(81);
    const result = await answerCard(
      services,
      { sessionId: start.sessionId, cardId: 81, rating: 3, timeMs: 1 },
      time.env,
    );
    expect((await getCard(services, 82))?.queue).toBe(0);
    expect(result.next?.cardId).toBe(82);
    const undo: UndoEntry[] = await createReader(await collectionDb(services)).getAll('undo');
    expect(undo[0]?.ops.filter((op) => op.store === 'cards')).toHaveLength(1);
  });
});
