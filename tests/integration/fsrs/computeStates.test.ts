// TC-157: fsrs.computeStates over DS-04 histories (FR-086, BR-039, API-022; plan IU-023).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, CollectionConfig, Preset, RevlogEntry } from '../../../src/domain/model/types';
import { memoryStateFromRevlog } from '../../../src/domain/scheduler/fsrs/history';
import { createFsrsModel } from '../../../src/domain/scheduler/fsrs/model';
import { PROFILES, simulateProfile } from '../../../src/domain/scheduler/fsrs/simulate';
import { RecallError } from '../../../src/shared/errors';
import type { Progress } from '../../../src/shared/rpc';
import { methods as collectionMethods } from '../../../src/worker/rpc/methods/collection';
import { methods } from '../../../src/worker/rpc/methods/fsrs';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { createRepo } from '../../../src/worker/store/repo';
import { BULK_CHUNK, runCommand } from '../../../src/worker/store/tx';

const NAME = 'recall-tc157';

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

function call(name: string, params: unknown, ctx: MethodContext): Promise<unknown> {
  const method = methods[name] ?? collectionMethods[name];
  if (!method) throw new Error(`${name} is not registered`);
  return Promise.resolve().then(() => method(params, ctx));
}

const profile = PROFILES[0];
if (!profile) throw new Error('no DS-04 profile');
const history = simulateProfile(profile);
const template = history.cards[0];
if (!template) throw new Error('DS-04 profile without cards');
const derivedOnly: Card = { ...template, id: 9_000_000_000_001, type: 2, queue: 2, ivl: 25, factor: 2300 };
const newCard: Card = { ...template, id: 9_000_000_000_002, type: 0, queue: 0, ivl: 0, factor: 0, due: 1 };

async function seed(): Promise<void> {
  await call('collection.open', {}, context());
  const db = await collectionDb(services);
  const cards = [...history.cards, derivedOnly, newCard];
  for (let i = 0; i < cards.length; i += BULK_CHUNK) {
    await runCommand(db, ['cards'], services.lock, async (tx) => {
      const repo = createRepo(tx);
      for (const c of cards.slice(i, i + BULK_CHUNK)) await repo.put('cards', c);
    });
  }
  for (let i = 0; i < history.revlog.length; i += BULK_CHUNK) {
    await runCommand(db, ['revlog'], services.lock, async (tx) => {
      const repo = createRepo(tx);
      for (const r of history.revlog.slice(i, i + BULK_CHUNK)) await repo.put('revlog', r);
    });
  }
}

async function readAll(): Promise<{ cards: Card[]; config: CollectionConfig; preset: Preset }> {
  const db = await collectionDb(services);
  const cards = (await db.getAll('cards')) as Card[];
  const meta = (await db.get('meta', 'config')) as { value: CollectionConfig };
  const preset = (await db.get('presets', 1)) as Preset;
  return { cards, config: meta.value, preset };
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  (await prepareCollection(NAME)).close();
  await seed();
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-157 fsrs.computeStates (AC-IU-023-4)', () => {
  it('gives every reviewed card a memory state from its revlog and reports progress', async () => {
    const progress: Progress[] = [];
    const result = await call('fsrs.computeStates', {}, context(progress));
    const total = history.cards.length + 2;
    expect(result).toEqual({ cards: total, fromHistory: history.cards.length, fromSm2: 1, none: 1 });

    const { cards, config, preset } = await readAll();
    const model = createFsrsModel(preset);
    const byCard = new Map<number, RevlogEntry[]>();
    for (const r of history.revlog) byCard.set(r.cid, [...(byCard.get(r.cid) ?? []), r]);
    for (const c of cards) {
      if (c.id === newCard.id) {
        expect(c.fsrs).toBeUndefined();
        continue;
      }
      expect(c.fsrs).toBeDefined();
      expect(c.fsrs?.dr).toBe(preset.desiredRetention);
    }
    for (const c of history.cards.slice(0, 50)) {
      const expected = memoryStateFromRevlog(c, byCard.get(c.id) ?? [], model, config);
      const stored = cards.find((x) => x.id === c.id);
      expect(stored?.fsrs).toEqual({
        s: expected.state?.stability,
        d: expected.state?.difficulty,
        dr: preset.desiredRetention,
        lrt: expected.lrt,
      });
    }
    const derived = cards.find((c) => c.id === derivedOnly.id);
    expect(derived?.fsrs?.s).toBeCloseTo(25, 6);

    expect(progress.length).toBeGreaterThanOrEqual(2);
    expect(progress.at(-1)).toEqual({ phase: 'fsrs.computeStates', done: total, total });
    for (let i = 1; i < progress.length; i += 1) {
      expect(progress[i]?.done ?? 0).toBeGreaterThanOrEqual(progress[i - 1]?.done ?? 0);
    }
  }, 120_000);

  it('limits the run to the cards of one preset', async () => {
    const result = await call('fsrs.computeStates', { presetId: 999 }, context());
    expect(result).toEqual({ cards: 0, fromHistory: 0, fromSm2: 0, none: 0 });
    const done = await call('fsrs.computeStates', { presetId: 1 }, context());
    expect(done).toMatchObject({ cards: history.cards.length + 2 });
  }, 120_000);

  it('can be cancelled between chunks; finished chunks stay written', async () => {
    await expect(call('fsrs.computeStates', {}, context([], 1))).rejects.toMatchObject({ code: 'CANCELLED' });
    const { cards } = await readAll();
    const withState = cards.filter((c) => c.fsrs !== undefined).length;
    expect(withState).toBeGreaterThan(0);
    expect(withState).toBeLessThan(history.cards.length);
  }, 120_000);

  it('rejects bad params with VALIDATION', async () => {
    for (const bad of [{ presetId: 'x' }, { other: 1 }, 'x', []]) {
      await expect(call('fsrs.computeStates', bad, context())).rejects.toMatchObject({ code: 'VALIDATION' });
    }
  });
});
