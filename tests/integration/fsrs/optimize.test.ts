// TC-240: fsrs.optimize on DS-04 histories (FR-087, AS-007, API-022; plan IU-039).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { default_w } from 'ts-fsrs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Preset } from '../../../src/domain/model/types';
import { buildTrainingSet, logLoss } from '../../../src/domain/scheduler/fsrs/optimize';
import { PROFILES, simulateProfile, type Ds04History } from '../../../src/domain/scheduler/fsrs/simulate';
import { RecallError } from '../../../src/shared/errors';
import type { Progress } from '../../../src/shared/rpc';
import { methods as collectionMethods } from '../../../src/worker/rpc/methods/collection';
import { methods } from '../../../src/worker/rpc/methods/fsrsOptimize';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { createRepo } from '../../../src/worker/store/repo';
import { BULK_CHUNK, runCommand } from '../../../src/worker/store/tx';

const NAME = 'recall-tc240';
/** Allowed excess of the optimised loss over the generating parameters' loss (AS-007). */
const TOLERANCE = 0.002;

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

async function seed(history: Ds04History): Promise<void> {
  await call('collection.open', {}, context());
  const db = await collectionDb(services);
  for (let i = 0; i < history.cards.length; i += BULK_CHUNK) {
    await runCommand(db, ['cards'], services.lock, async (tx) => {
      const repo = createRepo(tx);
      for (const c of history.cards.slice(i, i + BULK_CHUNK)) await repo.put('cards', c);
    });
  }
  for (let i = 0; i < history.revlog.length; i += BULK_CHUNK) {
    await runCommand(db, ['revlog'], services.lock, async (tx) => {
      const repo = createRepo(tx);
      for (const r of history.revlog.slice(i, i + BULK_CHUNK)) await repo.put('revlog', r);
    });
  }
}

async function preset(): Promise<Preset> {
  const db = await collectionDb(services);
  return (await db.get('presets', 1)) as Preset;
}

interface Result {
  params: number[];
  logLoss: number;
  defaultLogLoss: number;
  currentLogLoss: number;
  reviews: number;
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  (await prepareCollection(NAME)).close();
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-240 fsrs.optimize (AC-IU-039-1, AC-IU-039-2)', () => {
  for (const profile of PROFILES) {
    it(`beats the defaults and meets the tolerance on the '${profile.name}' profile`, async () => {
      const history = simulateProfile(profile);
      await seed(history);
      const before = await preset();
      const progress: Progress[] = [];
      const started = performance.now();
      const result = (await call('fsrs.optimize', { presetId: 1 }, context(progress))) as Result;
      const ms = performance.now() - started;

      const db = await collectionDb(services);
      const { crt } = ((await db.get('meta', 'config')) as { value: { crt: number } }).value;
      const set = buildTrainingSet(history.revlog, (t) => Math.floor((Math.floor(t / 1000) - crt) / 86_400));
      const generating = logLoss([...profile.w], set);

      expect(result.params).toHaveLength(21);
      expect(result.logLoss).toBeCloseTo(logLoss(result.params, set), 10);
      expect(result.defaultLogLoss).toBeCloseTo(logLoss([...default_w], set), 10);
      expect(result.logLoss).toBeLessThanOrEqual(generating + TOLERANCE);
      if (profile.name === 'default') expect(result.logLoss).toBeLessThanOrEqual(result.defaultLogLoss + TOLERANCE);
      else expect(result.logLoss).toBeLessThan(result.defaultLogLoss);
      expect(result.reviews).toBeGreaterThan(10_000);

      expect(progress.length).toBeGreaterThan(2);
      expect(progress.every((p) => p.phase === 'fsrs.optimize')).toBe(true);
      expect(progress.at(-1)?.done).toBe(progress.at(-1)?.total);
      expect(await preset()).toEqual(before);
      console.info(
        `TC-240 ${profile.name}: ${String(result.reviews)} reviews, ${String(Math.round(ms))} ms, loss ${result.logLoss.toFixed(5)}` +
          ` (defaults ${result.defaultLogLoss.toFixed(5)}, generating ${generating.toFixed(5)})`,
      );
    }, 60_000);
  }

  it('ends with CANCELLED when cancelled during training and saves nothing', async () => {
    const profile = PROFILES[1];
    if (!profile) throw new Error('no DS-04 profile');
    await seed(simulateProfile(profile));
    const before = await preset();
    const progress: Progress[] = [];
    const run = call('fsrs.optimize', { presetId: 1 }, context(progress, 10));
    await expect(run).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(progress.length).toBeGreaterThan(0);
    expect(await preset()).toEqual(before);
  }, 60_000);

  it('refuses with VALIDATION when the preset has too few reviews', async () => {
    const profile = PROFILES[0];
    if (!profile) throw new Error('no DS-04 profile');
    const history = simulateProfile(profile);
    const cards = history.cards.slice(0, 20);
    const ids = new Set(cards.map((c) => c.id));
    await seed({ cards, revlog: history.revlog.filter((r) => ids.has(r.cid)) });
    await expect(call('fsrs.optimize', { presetId: 1 }, context())).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('validates its parameters', async () => {
    await call('collection.open', {}, context());
    await expect(call('fsrs.optimize', {}, context())).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(call('fsrs.optimize', { presetId: 1, x: 1 }, context())).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(call('fsrs.optimize', { presetId: 999 }, context())).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
