// Study RPC methods and interval labels (plan IU-024): parameter validation (§9.5), a session
// through the registered methods, and the label format of FR-069.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Interval } from '../../../src/domain/scheduler/answer';
import { methods } from '../../../src/worker/rpc/methods/study';
import type { MethodContext } from '../../../src/worker/rpc/types';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { formatInterval, type StudyStart, type StudyStep } from '../../../src/worker/services/study';
import { cardOf, freshCollection, note, notetype, seed, servicesFor } from './helpers';

const services = servicesFor('recall-study-rpc');
const ctx: MethodContext = {
  services,
  signal: new AbortController().signal,
  progress: () => undefined,
  throwIfCancelled: () => undefined,
};
function call<T>(method: string, params?: unknown): Promise<T> {
  const fn = methods[method];
  if (!fn) return Promise.reject(new Error(`${method} is not registered`));
  return Promise.resolve().then(() => fn(params, ctx) as T);
}

beforeEach(async () => {
  await freshCollection(services);
});
afterEach(() => {
  closeCollectionDb();
});

describe('study methods', () => {
  it('runs a session with the device clock', async () => {
    const basic = (await notetype(services, 'Basic')).id;
    await seed(services, { notes: [note(1, basic, ['Q', 'A'])], cards: [cardOf(1, 1, 1, 'new', 1)] });
    const start = await call<StudyStart>('study.start', { deckId: 1 });
    expect(start.card?.cardId).toBe(1);
    expect(start.counts).toEqual({ new: 1, learn: 0, review: 0 });
    const step = await call<StudyStep>('study.answer', {
      sessionId: start.sessionId,
      cardId: 1,
      rating: 4,
      timeMs: 1500,
    });
    expect(step).toEqual({ counts: { new: 0, learn: 0, review: 0 }, next: null });
    expect(await call<StudyStep>('study.next', { sessionId: start.sessionId })).toEqual(step);
  });

  it.each([
    ['study.start', undefined, undefined],
    ['study.start', { deckId: '1' }, 'deckId'],
    ['study.answer', { sessionId: '1.1', cardId: 1, rating: 5, timeMs: 1 }, 'rating'],
    ['study.answer', { sessionId: '1.1', cardId: 1.5, rating: 3, timeMs: 1 }, 'cardId'],
    ['study.answer', { sessionId: '1.1', cardId: 1, rating: 3, timeMs: -1 }, 'timeMs'],
    ['study.answer', { sessionId: '', cardId: 1, rating: 3, timeMs: 1 }, 'sessionId'],
    ['study.next', { sessionId: 'nonsense' }, 'sessionId'],
  ])('%s rejects %j', async (method, params, field) => {
    const error = await call(method, params).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'VALIDATION' });
    if (field) expect(error).toMatchObject({ details: { field } });
  });

  it('rejects an answer to a buried card and a missing card', async () => {
    const basic = (await notetype(services, 'Basic')).id;
    await seed(services, {
      notes: [note(1, basic, ['Q', 'A'])],
      cards: [{ ...cardOf(1, 1, 1, 'new', 1), queue: -2 }],
      // The rollover of the device's day has run, so the card stays buried.
      config: { extra: { lastUnburied: Number.MAX_SAFE_INTEGER } },
    });
    const start = await call<StudyStart>('study.start', { deckId: 1 });
    await expect(
      call('study.answer', { sessionId: start.sessionId, cardId: 1, rating: 3, timeMs: 1 }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      call('study.answer', { sessionId: start.sessionId, cardId: 9, rating: 3, timeMs: 1 }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('interval labels (FR-069)', () => {
  // [interval, label, why]
  const rows: Array<[Interval, string, string]> = [
    [{ unit: 'seconds', value: 30 }, '<1m', 'under a minute'],
    [{ unit: 'seconds', value: 60 }, '1m', 'first learning step'],
    [{ unit: 'seconds', value: 600 }, '10m', 'minutes are rounded'],
    [{ unit: 'seconds', value: 5400 }, '1.5h', 'hours with one decimal'],
    [{ unit: 'seconds', value: 86_400 }, '1d', 'a one-day step'],
    [{ unit: 'days', value: 1 }, '1d', 'graduating interval'],
    [{ unit: 'days', value: 29 }, '29d', 'days below a month'],
    [{ unit: 'days', value: 45 }, '1.5mo', 'months of 30 days'],
    [{ unit: 'days', value: 60 }, '2mo', 'no trailing .0'],
    [{ unit: 'days', value: 400 }, '1.1y', 'years of 365 days'],
  ];
  it.each(rows)('%j → %s (%s)', (interval, label) => {
    expect(formatInterval(interval)).toBe(label);
  });
});
