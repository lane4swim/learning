// TC-149: stats.rebuild over 50k revlog rows writes the aggregates the incremental path produces,
// in chunks with progress (BR-071, AC-IU-035-3; plan IU-035).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, CollectionConfig, DailyStats, RevlogEntry } from '../../../src/domain/model/types';
import { applyAnswer, revlogDay } from '../../../src/domain/stats/aggregate';
import { RecallError } from '../../../src/shared/errors';
import type { Progress } from '../../../src/shared/rpc';
import { methods } from '../../../src/worker/rpc/methods/stats';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb, openCollection } from '../../../src/worker/services/collection';
import { rebuildStats } from '../../../src/worker/services/statsRebuild';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { createRepo } from '../../../src/worker/store/repo';
import { BULK_CHUNK, runCommand } from '../../../src/worker/store/tx';

const NAME = 'recall-tc149';
const CREATED = Date.UTC(2027, 0, 10, 12, 0, 0);
const OFFSET = -60;
const env = { now: () => CREATED + 400 * 86_400_000, timezoneOffset: () => OFFSET };
const services = {
  lock: { state: 'writer', assertWriter: () => undefined },
  activeDatabase: NAME,
} as unknown as WorkerServices;

function context(progress: Progress[] = [], cancelAfter = Number.POSITIVE_INFINITY): MethodContext {
  let checks = 0;
  return {
    services,
    signal: new AbortController().signal,
    progress: (p) => progress.push(p),
    throwIfCancelled: () => {
      checks += 1;
      if (checks > cancelAfter) throw new RecallError('CANCELLED', 'Cancelled');
    },
  };
}

const ROWS = 50_000;
const CARDS = 1500;
let expected: DailyStats[] = [];

function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function seed(): Promise<void> {
  await openCollection(services, { now: () => CREATED, timezoneOffset: () => OFFSET, randomUUID: () => 'id' });
  const db = await collectionDb(services);
  const config = ((await db.get('meta', 'config')) as { value: CollectionConfig }).value;
  const random = generator(149);
  const cards: Card[] = Array.from({ length: CARDS }, (_, i) => ({
    id: 10_000 + i,
    nid: 10_000 + i,
    did: i % 10 === 0 ? 99 : 1 + (i % 4), // every tenth card sits in filtered deck 99, home deck 7
    odid: i % 10 === 0 ? 7 : 0,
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
    flags: 0,
  }));
  const ivl = new Map<number, number>();
  const records = new Map<string, DailyStats>();
  const revlog: RevlogEntry[] = [];
  let clock = CREATED;
  for (let i = 0; i < ROWS; i += 1) {
    clock += 1 + Math.floor(random() * 600_000);
    const card = cards[Math.floor(random() * CARDS)];
    if (!card) continue;
    const last = ivl.get(card.id);
    const ease = (1 + Math.floor(random() * 4)) as 1 | 2 | 3 | 4;
    const entry: RevlogEntry = {
      id: clock,
      cid: card.id,
      ease,
      ivl: ease === 1 ? -600 : (last ?? 0) + 1 + Math.floor(random() * 30),
      lastIvl: last ?? 0,
      factor: 2500,
      time: Math.floor(random() * 30_000),
      type: last === undefined ? 0 : ease === 1 ? 2 : 1,
    };
    ivl.set(card.id, Math.max(0, entry.ivl));
    revlog.push(entry);
    // the incremental path, as IU-024 will run it per answer
    const did = card.odid !== 0 ? card.odid : card.did;
    const day = revlogDay(entry.id, config, OFFSET);
    const key = `${String(day)}/${String(did)}`;
    records.set(key, applyAnswer(records.get(key), { day, did, entry, introduced: last === undefined }));
  }
  expected = [...records.values()].sort((a, b) => a.day - b.day || a.did - b.did);
  for (let i = 0; i < revlog.length; i += BULK_CHUNK) {
    await runCommand(db, ['revlog', 'cards'], services.lock, async (tx) => {
      const repo = createRepo(tx);
      if (i === 0) for (const c of cards) await repo.put('cards', c);
      for (const r of revlog.slice(i, i + BULK_CHUNK)) await repo.put('revlog', r);
    });
  }
  // a stale aggregate that the rebuild must remove
  await runCommand(db, ['dailyStats'], services.lock, async (tx) => {
    await createRepo(tx).put('dailyStats', {
      ...applyAnswer(undefined, { day: -5, did: 1, entry: revlog[0] as RevlogEntry, introduced: false }),
    });
  });
}

async function stored(): Promise<DailyStats[]> {
  const db = await collectionDb(services);
  return ((await db.getAll('dailyStats')) as DailyStats[]).sort((a, b) => a.day - b.day || a.did - b.did);
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  (await prepareCollection(NAME)).close();
  await seed();
}, 120_000);
afterEach(() => {
  closeCollectionDb();
});

describe('TC-149 stats.rebuild', () => {
  it('writes the aggregates of the incremental path, in chunks with progress', async () => {
    const progress: Progress[] = [];
    const result = await rebuildStats(context(progress), env);
    expect(result).toEqual({ revlog: ROWS, records: expected.length });
    expect(await stored()).toEqual(expected);
    expect(progress.length).toBe(Math.ceil(ROWS / BULK_CHUNK));
    expect(progress.at(-1)).toEqual({ phase: 'stats.rebuild', done: ROWS, total: ROWS });
  }, 120_000);

  it('is cancellable between chunks', async () => {
    await expect(rebuildStats(context([], 2), env)).rejects.toMatchObject({ code: 'CANCELLED' });
    const partial = await stored();
    expect(partial.reduce((n, r) => n + r.count, 0)).toBe(2 * BULK_CHUNK);
  }, 120_000);

  it('is registered as stats.rebuild and rejects parameters', async () => {
    const method = methods['stats.rebuild'];
    if (!method) throw new Error('stats.rebuild missing');
    await expect(Promise.resolve().then(() => method({ x: 1 }, context()))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(Promise.resolve().then(() => method([], context()))).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});
