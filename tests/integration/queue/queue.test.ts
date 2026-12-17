// Worker queue adapter (plan IU-020): candidates come from the `sched` index per deck of the
// subtree, and the result equals the pure queue builder on the same collection (BR-025).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, CollectionConfig, Deck, Preset } from '../../../src/domain/model/types';
import { dayNumber } from '../../../src/domain/scheduler/day';
import { deckCounts } from '../../../src/domain/scheduler/queue';
import type { WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb, openCollection } from '../../../src/worker/services/collection';
import { loadCounts, loadQueue } from '../../../src/worker/services/queue';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';
import { card, deck, preset } from '../../scenarios/queue/fixtures';

const NAME = 'recall-queue';
const CREATED = Date.UTC(2027, 0, 10, 12, 0, 0);
const NOW = CREATED + 20 * 86_400_000;
const services = {
  lock: { state: 'writer', assertWriter: () => undefined },
  activeDatabase: NAME,
} as unknown as WorkerServices;
const env = { now: () => NOW, timezoneOffset: () => 0 };

let today = 0;
let all: { decks: Deck[]; presets: Preset[]; cards: Card[] };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  (await prepareCollection(NAME)).close();
  await openCollection(services, { now: () => CREATED, timezoneOffset: () => 0, randomUUID: () => 'id' });
  const db = await collectionDb(services);
  const config = ((await db.get('meta', 'config')) as { value: CollectionConfig }).value;
  today = dayNumber(config, NOW, 0);
  const nowS = NOW / 1000;
  const decks = [deck(1, 'Default', 1), deck(30, 'Lang', 2), deck(31, 'Lang::German', 2), deck(40, 'Other', 1)];
  for (const d of decks) {
    d.newToday = [today, 0];
    d.revToday = [today, 0];
  }
  const presets = [preset(1, { newPerDay: 20 }), preset(2, { newPerDay: 3, buryNew: true })];
  const cards: Card[] = [];
  let id = 1;
  const add = (did: number, kind: 'new' | 'review' | 'learn' | 'interday', due: number, change: Partial<Card> = {}) => {
    cards.push(card(id, did, kind, due, { nid: id, ...change }));
    id += 1;
  };
  // Lang::German: 8 new cards in notes of two siblings each (bury new on). The new limit is 3,
  // so the adapter first loads 3 cards, finds one buried sibling among them and loads more.
  for (let i = 0; i < 8; i += 1) add(31, 'new', i + 1, { nid: 900 + Math.floor(i / 2), ord: i % 2 });
  add(31, 'review', today - 2);
  add(31, 'review', today + 1); // not due
  add(31, 'learn', nowS - 30);
  add(30, 'interday', today);
  add(40, 'review', today); // other subtree
  all = { decks, presets, cards };
  await runCommand(db, ['decks', 'presets', 'cards'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    for (const d of decks) await repo.put('decks', d);
    for (const p of presets) await repo.put('presets', p);
    for (const c of cards) await repo.put('cards', c);
  });
});
afterEach(() => {
  closeCollectionDb();
});

describe('worker queue adapter', () => {
  it('builds the same queue and counts as the pure builder over the whole collection', async () => {
    const pure = deckCounts({
      rootDeckId: 30,
      ...all,
      today,
      nowMs: NOW,
      collapseTime: 1200,
    });
    expect(pure).toEqual({ new: 3, learn: 2, review: 1 });
    expect(await loadCounts(services, 30, env)).toEqual(pure);
    const queue = await loadQueue(services, 30, env);
    expect(queue.main.filter((e) => e.kind === 'new').map((e) => e.card.nid)).toEqual([900, 901, 902]);
    expect(queue.learning).toHaveLength(1);
  });

  it('rejects an unknown deck with NOT_FOUND', async () => {
    await expect(loadQueue(services, 12345, env)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
