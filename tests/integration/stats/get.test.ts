// TC-234 (FR-105…FR-108, FR-110, BR-071, API-021): stats.get for a deck subtree and for the whole
// collection equals hand-computed values; daily panels come from the aggregates only (the revlog
// holds decoy entries that would change the figures if it were read). Plan IU-048.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card, CollectionConfig, DailyStats, FilteredDeck, RevlogEntry } from '../../../src/domain/model/types';
import { dayNumber } from '../../../src/domain/scheduler/day';
import { emptyStats } from '../../../src/domain/stats/aggregate';
import { RecallError } from '../../../src/shared/errors';
import { methods } from '../../../src/worker/rpc/methods/stats';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb, openCollection } from '../../../src/worker/services/collection';
import { createDeck } from '../../../src/worker/services/decks';
import { setStatsEnv, type Stats } from '../../../src/worker/services/stats';
import { createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';

const NAME = 'recall-tc234';
const CREATED = Date.UTC(2027, 0, 10, 12, 0, 0);
const OFFSET = -60;
const NOW = CREATED + 200 * 86_400_000;
const env = { now: () => NOW, timezoneOffset: () => OFFSET };
const services = {
  lock: { state: 'writer', assertWriter: () => undefined },
  activeDatabase: NAME,
} as unknown as WorkerServices;
const ctx: MethodContext = {
  services,
  signal: new AbortController().signal,
  progress: () => undefined,
  throwIfCancelled: () => undefined,
};

let today = 0;
let parent = 0;
let child = 0;
let other = 0;
const FILTERED = 9_000;

function card(id: number, patch: Partial<Card>): Card {
  return {
    id,
    nid: id,
    did: 1,
    ord: 0,
    mod: 0,
    type: 2,
    queue: 2,
    due: 0,
    ivl: 10,
    factor: 2500,
    reps: 1,
    lapses: 0,
    left: 0,
    odue: 0,
    odid: 0,
    flags: 0,
    ...patch,
  };
}

const stats = (day: number, did: number, patch: Partial<DailyStats>): DailyStats => ({
  ...emptyStats(day, did),
  ...patch,
});

async function get(params: unknown): Promise<Stats> {
  return (await methods['stats.get']?.(params, ctx)) as Stats;
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  await openCollection(services, { now: () => CREATED, timezoneOffset: () => OFFSET, randomUUID: () => 'id' });
  const db = await collectionDb(services);
  const config = ((await db.get('meta', 'config')) as { value: CollectionConfig }).value;
  today = dayNumber(config, NOW, OFFSET);
  setStatsEnv(env);
  parent = (await createDeck(services, 'Parent', env)).id;
  child = (await createDeck(services, 'Parent::Child', env)).id;
  other = (await createDeck(services, 'Other', env)).id;
  const filtered: FilteredDeck = {
    id: FILTERED,
    name: 'Filtered',
    nameKey: 'filtered',
    mod: 0,
    dyn: 1,
    terms: [['deck:Parent', 100, 0]],
    resched: true,
  };
  const cards: Card[] = [
    card(1, { did: parent, type: 0, queue: 0, ivl: 0, factor: 0 }),
    card(2, { did: parent, type: 2, queue: 2, due: today, ivl: 5 }),
    card(3, { did: child, type: 2, queue: 2, due: today - 3, ivl: 40, factor: 2100 }),
    card(4, { did: child, type: 1, queue: 1, due: Math.floor(NOW / 1000) + 600, ivl: 0 }),
    card(5, {
      did: FILTERED,
      odid: child,
      type: 2,
      queue: 2,
      due: -100,
      odue: today + 2,
      ivl: 25,
      fsrs: { s: 30, d: 5.5 },
    }),
    card(6, { did: other, type: 2, queue: 2, due: today + 1, ivl: 3 }),
    card(7, { did: other, type: 2, queue: -1, due: today + 4, ivl: 100 }),
  ];
  const records = [
    stats(today, parent, {
      count: 4,
      timeMs: 40_000,
      again: 1,
      byType: [1, 3, 0, 0, 0],
      youngCorrect: 2,
      youngTotal: 3,
    }),
    stats(today, child, { count: 2, timeMs: 10_000, byType: [0, 2, 0, 0, 0], matureCorrect: 1, matureTotal: 2 }),
    stats(today, other, { count: 5, timeMs: 5_000, again: 2, byType: [0, 5, 0, 0, 0], introduced: 1 }),
    stats(today - 1, child, { count: 3, timeMs: 3_000, byType: [0, 2, 1, 0, 0] }),
    stats(today - 40, parent, { count: 8, byType: [0, 8, 0, 0, 0] }),
  ];
  // Decoys: answers today that the aggregates do not contain. Reading the revlog would show them.
  const decoys: RevlogEntry[] = Array.from({ length: 20 }, (_, i) => ({
    id: NOW - 1000 - i,
    cid: 2,
    ease: 3,
    ivl: 5,
    lastIvl: 4,
    factor: 2500,
    time: 1000,
    type: 1,
  }));
  await runCommand(db, ['decks', 'cards', 'dailyStats', 'revlog'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    await repo.put('decks', filtered);
    for (const c of cards) await repo.put('cards', c);
    for (const r of records) await repo.put('dailyStats', r);
    for (const r of decoys) await repo.put('revlog', r);
  });
});

afterEach(() => {
  setStatsEnv(undefined);
  closeCollectionDb();
});

describe('TC-234 stats.get', () => {
  it('scopes a deck to its subtree by home deck', async () => {
    const result = await get({ deckId: parent, range: '1m' });
    expect(result.scope).toEqual({ deckId: parent, deckIds: [parent, child].sort((a, b) => a - b) });
    expect(result.day).toBe(today);
    expect(result.today).toEqual({
      studied: 6,
      timeMs: 50_000,
      again: 1,
      introduced: 0,
      youngCorrect: 2,
      youngTotal: 3,
      matureCorrect: 1,
      matureTotal: 2,
    });
    expect(result.counts).toEqual({ new: 1, learning: 1, relearning: 0, young: 1, mature: 2, suspended: 0, buried: 0 });
    expect(result.forecast.slice(0, 3)).toEqual([3, 0, 1]); // card 2, overdue 3, learning 4; card 5 by odue
    expect(result.forecast).toHaveLength(30);
    expect(result.overdue).toBe(1);
    expect(result.reviews.at(-1)?.count).toBe(6);
    expect(result.reviews.at(-2)?.count).toBe(3);
    expect(result.reviews.reduce((n, r) => n + r.count, 0)).toBe(9);
    expect(result.heatmap.reduce((n, c) => n + c, 0)).toBe(17);
    expect(result.difficulty.reduce((n, b) => n + b.count, 0)).toBe(1);
    expect(result.ease.find((b) => b.from === 210)?.count).toBe(1);
  });

  it('a child deck excludes its parent; filtered cards count for their home deck', async () => {
    const result = await get({ deckId: child, range: '3m' });
    expect(result.scope.deckIds).toEqual([child]);
    expect(result.today.studied).toBe(2);
    expect(result.counts).toEqual({ new: 0, learning: 1, relearning: 0, young: 0, mature: 2, suspended: 0, buried: 0 });
    expect(result.forecast).toHaveLength(90);
  });

  it('covers the whole collection without a deck', async () => {
    const result = await get({ range: '1y' });
    expect(result.scope.deckId).toBeNull();
    expect(result.today.studied).toBe(11);
    expect(result.today.introduced).toBe(1);
    expect(result.counts).toEqual({ new: 1, learning: 1, relearning: 0, young: 2, mature: 2, suspended: 1, buried: 0 });
    expect(result.forecast.slice(0, 3)).toEqual([3, 1, 1]);
    expect(result.reviews).toHaveLength(365);
    expect(result.reviews.reduce((n, r) => n + r.count, 0)).toBe(22);
  });

  describe('card panels cache (#62)', () => {
    /** Counts the requests that read card records. */
    function cardReads(): () => number {
      const stores = vi.spyOn(IDBObjectStore.prototype, 'getAll');
      const indexes = vi.spyOn(IDBIndex.prototype, 'getAll');
      return () =>
        stores.mock.contexts.filter((store) => (store as IDBObjectStore).name === 'cards').length +
        indexes.mock.contexts.filter((index) => (index as IDBIndex).objectStore.name === 'cards').length;
    }

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('answers a repeated call without reading the cards until a command writes', async () => {
      const reads = cardReads();
      const first = await get({ range: '1y' });
      const afterFirst = reads();
      expect(afterFirst).toBeGreaterThan(0);

      expect(await get({ range: '1y' })).toEqual(first);
      expect(reads()).toBe(afterFirst);

      // A deck scope is cached on its own.
      await get({ deckId: parent, range: '1y' });
      const afterDeck = reads();
      expect(afterDeck).toBeGreaterThan(afterFirst);
      await get({ deckId: parent, range: '1y' });
      expect(reads()).toBe(afterDeck);

      // Any command invalidates: suspend a new card.
      const db = await collectionDb(services);
      const fresh = (await db.getAll('cards')) as Card[];
      const target = fresh.find((c) => c.queue === 0);
      if (!target) throw new Error('fixture has a new card');
      await runCommand(db, ['cards'], services.lock, async (tx) => {
        await createRepo(tx).put('cards', { ...target, queue: -1 });
      });
      const after = await get({ range: '1y' });
      expect(reads()).toBeGreaterThan(afterDeck);
      expect(after.counts.new).toBe(first.counts.new - 1);
      expect(after.counts.suspended).toBe(first.counts.suspended + 1);
    });

    it('recomputes on another day and does not cache in a read-only instance', async () => {
      const reads = cardReads();
      await get({ range: '1m' });
      const once = reads();
      setStatsEnv({ now: () => NOW + 86_400_000, timezoneOffset: () => OFFSET });
      await get({ range: '1m' });
      expect(reads()).toBeGreaterThan(once);

      const readOnly: MethodContext = {
        ...ctx,
        services: {
          ...services,
          lock: { state: 'read-only', assertWriter: () => undefined },
        } as unknown as WorkerServices,
      };
      const twice = reads();
      await methods['stats.get']?.({ range: '1m' }, readOnly);
      await methods['stats.get']?.({ range: '1m' }, readOnly);
      expect(reads()).toBeGreaterThanOrEqual(twice + 2);
    });
  });

  it('validates its parameters', async () => {
    await expect(get({ range: '2w' })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(get({})).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(get({ deckId: 'x', range: '1m' })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(get({ deckId: 424242, range: '1m' })).rejects.toBeInstanceOf(RecallError);
    await expect(get({ deckId: 424242, range: '1m' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(get({ deckId: FILTERED, range: '1m' })).resolves.toMatchObject({ scope: { deckIds: [FILTERED] } });
  });
});
