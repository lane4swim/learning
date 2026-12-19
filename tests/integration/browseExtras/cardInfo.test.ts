// TC-231 (AC-IU-047-1; FR-101, API-025): card.info returns the card, its note summary, the revlog
// newest first, the FSRS memory state and the retrievability now (null without a memory state);
// an unknown card is NOT_FOUND and bad parameters are VALIDATION.
import 'fake-indexeddb/auto';
import { forgetting_curve } from 'ts-fsrs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RevlogEntry } from '../../../src/domain/model/types';
import { DEFAULT_PARAMS } from '../../../src/domain/scheduler/fsrs/params';
import { dayNumber } from '../../../src/domain/scheduler/day';
import { RecallError } from '../../../src/shared/errors';
import { methods } from '../../../src/worker/rpc/methods/cardInfo';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { setCardInfoEnv } from '../../../src/worker/services/cardInfo';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';
import {
  NOON,
  cardOf,
  config,
  dayAt,
  deckOn,
  freshCollection,
  note,
  notetype,
  seed,
  servicesFor,
} from '../study/helpers';

const services: WorkerServices = servicesFor('recall-card-info');
let restoreEnv: () => void = () => undefined;
let today = 0;

function ctx(): MethodContext {
  return {
    services,
    signal: new AbortController().signal,
    progress: () => undefined,
    throwIfCancelled: () => undefined,
  };
}

interface Info {
  card: { id: number; queue: number; due: number };
  note: { id: number; notetypeName: string; sortField: string | number; tags: string[]; fields: string[] };
  deck: { id: number; name: string };
  revlog: RevlogEntry[];
  memoryState: { stability: number; difficulty: number } | null;
  retrievability: number | null;
  today: number;
}

function info(params: unknown): Promise<Info> {
  const fn = methods['card.info'];
  if (!fn) return Promise.reject(new Error('card.info is not registered'));
  return Promise.resolve().then(() => fn(params, ctx()) as Info);
}

function entry(id: number, cid: number, ease: 1 | 2 | 3 | 4, ivl: number, type: RevlogEntry['type']): RevlogEntry {
  return { id, cid, ease, ivl, lastIvl: 0, factor: 2500, time: 4000, type };
}

beforeEach(async () => {
  restoreEnv = setCardInfoEnv({ now: () => NOON, timezoneOffset: () => 0 });
  await freshCollection(services);
  today = await dayAt(services, NOON);
  const basic = (await notetype(services, 'Basic')).id;
  const lastReview = NOON - 4 * 86_400_000;
  await seed(services, {
    decks: [deckOn(today, 30, 'Lang', 1)],
    notes: [note(500, basic, ['Haus', 'house'], ['de']), note(600, basic, ['Baum', 'tree'])],
    cards: [
      cardOf(501, 500, 30, 'review', today + 6, {
        ivl: 10,
        fsrs: { s: 12.5, d: 6.2, lrt: Math.floor(lastReview / 1000) },
      }),
      cardOf(601, 600, 30, 'new', 4),
    ],
  });
  const db = await collectionDb(services);
  await runCommand(db, ['revlog'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    await repo.put('revlog', entry(lastReview - 20 * 86_400_000, 501, 3, 0, 0));
    await repo.put('revlog', entry(lastReview - 10 * 86_400_000, 501, 3, 10, 1));
    await repo.put('revlog', entry(lastReview, 501, 2, 10, 1));
    await repo.put('revlog', entry(lastReview - 5, 999, 3, 1, 1));
  });
});

afterEach(() => {
  restoreEnv();
  closeCollectionDb();
});

describe('TC-231 card.info', () => {
  it('returns the card, its note and deck, and the revlog newest first', async () => {
    const result = await info({ cardId: 501 });
    expect(result.card).toMatchObject({ id: 501, queue: 2, due: today + 6 });
    expect(result.note).toMatchObject({
      id: 500,
      notetypeName: 'Basic',
      sortField: 'Haus',
      tags: ['de'],
      fields: ['Haus', 'house'],
    });
    expect(result.deck).toEqual({ id: 30, name: 'Lang' });
    expect(result.today).toBe(today);
    expect(result.revlog.map((r) => r.cid)).toEqual([501, 501, 501]);
    const ids = result.revlog.map((r) => r.id);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
  });

  it('returns the memory state and the retrievability now from the forgetting curve', async () => {
    const result = await info({ cardId: 501 });
    expect(result.memoryState).toEqual({ stability: 12.5, difficulty: 6.2 });
    const cfg = await config(services);
    const lastDay = dayNumber(cfg, NOON - 4 * 86_400_000, 0);
    const expected = forgetting_curve(DEFAULT_PARAMS, today - lastDay, 12.5);
    expect(result.retrievability).toBeCloseTo(expected, 6);
    expect(result.retrievability).toBeLessThan(1);
    expect(result.retrievability).toBeGreaterThan(0.8);
  });

  it('has no memory state and no retrievability for a card without FSRS state', async () => {
    const result = await info({ cardId: 601 });
    expect(result.memoryState).toBeNull();
    expect(result.retrievability).toBeNull();
    expect(result.revlog).toEqual([]);
  });

  it('is NOT_FOUND for an unknown card and VALIDATION for bad parameters', async () => {
    await expect(info({ cardId: 12345 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    for (const params of [undefined, {}, { cardId: 'x' }, { cardId: 1.5 }]) {
      const error = await info(params).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RecallError);
      expect(error).toMatchObject({ code: 'VALIDATION', details: { field: 'cardId' } });
    }
  });
});
