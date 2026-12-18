// TC-152: WF-04 rollover — buried cards return to their queues (§11.1) and the per-deck today
// counters reset at the first activity of a new day (FR-093, BR-011, AC-IU-020-6; plan IU-020).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, CollectionConfig, Deck } from '../../../src/domain/model/types';
import { dayNumber } from '../../../src/domain/scheduler/day';
import { RecallError } from '../../../src/shared/errors';
import type { WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb, openCollection } from '../../../src/worker/services/collection';
import { runRollover } from '../../../src/worker/services/rollover';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';
import { card, deck } from '../../scenarios/queue/fixtures';

const NAME = 'recall-tc152';
const CREATED = Date.UTC(2027, 0, 10, 12, 0, 0);
const DAY_MS = 86_400_000;

function services(state: 'writer' | 'reader' = 'writer'): WorkerServices {
  const lock = {
    state,
    assertWriter() {
      if (state !== 'writer') throw new RecallError('DB_LOCKED_ELSEWHERE', 'read-only');
    },
  };
  return { lock, activeDatabase: NAME } as unknown as WorkerServices;
}

const env = (nowMs: number) => ({ now: () => nowMs, timezoneOffset: () => -60 });

async function config(): Promise<CollectionConfig> {
  const db = await collectionDb(services());
  return ((await db.get('meta', 'config')) as { value: CollectionConfig }).value;
}

async function seed(today: number): Promise<void> {
  const db = await collectionDb(services());
  const yesterday = today - 1;
  const cards: Card[] = [
    card(1, 1, 'new', 7, { queue: -2 }), // type 0 → queue 0
    card(2, 1, 'review', today, { queue: -3 }), // type 2 → queue 2
    card(3, 1, 'learn', 1_900_000_000, { queue: -2 }), // type 1, due in epoch seconds → queue 1
    card(4, 1, 'interday', today, { queue: -2 }), // type 1, due a day number → queue 3
    card(5, 1, 'review', today, { type: 3, queue: -3, due: 1_900_000_000 }), // relearning intraday → 1
    card(6, 1, 'review', today, { queue: -1 }), // suspended stays suspended
    card(7, 1, 'review', today), // untouched
  ];
  const decks: Deck[] = [
    {
      ...deck(1, 'Default'),
      newToday: [yesterday, 5],
      revToday: [yesterday, 9],
      lrnToday: [yesterday, 2],
      timeToday: [yesterday, 60_000],
    },
    { ...deck(2, 'Other'), newToday: [today, 3], revToday: [today, 1], lrnToday: [today, 0], timeToday: [today, 0] },
  ];
  await runCommand(db, ['cards', 'decks'], services().lock, async (tx) => {
    const repo = createRepo(tx);
    for (const c of cards) await repo.put('cards', c);
    for (const d of decks) await repo.put('decks', d);
  });
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  (await prepareCollection(NAME)).close();
  await openCollection(services(), { ...env(CREATED), randomUUID: () => 'id' });
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-152 rollover (WF-04)', () => {
  it('unburies cards per §11.1 and resets the today counters at the first activity of a new day', async () => {
    const now = CREATED + 3 * DAY_MS;
    const today = dayNumber(await config(), now, -60);
    expect(today).toBe(3);
    await runRollover(services(), env(CREATED)); // day 0 is done
    await seed(today);
    const result = await runRollover(services(), env(now));
    expect(result).toEqual({ today, ran: true, unburied: 5, decksReset: 1 });

    const db = await collectionDb(services());
    const queues = Object.fromEntries(((await db.getAll('cards')) as Card[]).map((c) => [c.id, c.queue]));
    expect(queues).toEqual({ 1: 0, 2: 2, 3: 1, 4: 3, 5: 1, 6: -1, 7: 2 });
    const decks = (await db.getAll('decks')) as Deck[];
    const byId = new Map(decks.map((d) => [d.id, d]));
    expect(byId.get(1)).toMatchObject({
      newToday: [today, 0],
      revToday: [today, 0],
      lrnToday: [today, 0],
      timeToday: [today, 0],
    });
    expect(byId.get(2)?.newToday).toEqual([today, 3]);
    expect((await config()).extra?.lastUnburied).toBe(today);
  });

  it('runs once per day: a card buried later the same day stays buried', async () => {
    const now = CREATED + DAY_MS;
    const today = dayNumber(await config(), now, -60);
    expect((await runRollover(services(), env(now))).ran).toBe(true);
    const db = await collectionDb(services());
    await runCommand(db, ['cards'], services().lock, async (tx) => {
      await createRepo(tx).put('cards', card(9, 1, 'review', today, { queue: -2 }));
    });
    expect(await runRollover(services(), env(now + 3_600_000))).toEqual({
      today,
      ran: false,
      unburied: 0,
      decksReset: 0,
    });
    expect(((await db.get('cards', 9)) as Card).queue).toBe(-2);
  });

  it('a read-only instance does not roll over', async () => {
    await expect(runRollover(services('reader'), env(CREATED + DAY_MS))).rejects.toMatchObject({
      code: 'DB_LOCKED_ELSEWHERE',
    });
  });
});
