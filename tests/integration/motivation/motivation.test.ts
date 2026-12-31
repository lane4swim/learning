// TC-254 (FR-138…FR-144, API-024, API-027…API-030, BR-072…BR-076): the motivation methods on a
// seeded collection. Plan IU-053.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, CollectionConfig, DailyStats, RevlogEntry } from '../../../src/domain/model/types';
import { expectedRemembered } from '../../../src/domain/motivation/forecast';
import { DEFAULT_PARAMS } from '../../../src/domain/scheduler/fsrs/params';
import { dayNumber, nextDayStart } from '../../../src/domain/scheduler/day';
import { emptyStats } from '../../../src/domain/stats/aggregate';
import type { WorkerToMain } from '../../../src/shared/rpc';
import { createDispatcher } from '../../../src/worker/rpc/dispatcher';
import { methods } from '../../../src/worker/rpc/methods/motivation';
import { methods as settingsMethods } from '../../../src/worker/rpc/methods/settings';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb, openCollection } from '../../../src/worker/services/collection';
import { createDeck } from '../../../src/worker/services/decks';
import { setMotivationEnv } from '../../../src/worker/services/motivation';
import { createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';

const NAME = 'recall-tc254';
const DAY_MS = 86_400_000;
const CREATED = Date.UTC(2027, 0, 10, 12, 0, 0);
const OFFSET = -60;
const NOW = CREATED + 200 * DAY_MS;
let clock = NOW;
const env = { now: () => clock, timezoneOffset: () => OFFSET };
const writer = {
  lock: { state: 'writer', assertWriter: () => undefined },
  activeDatabase: NAME,
} as unknown as WorkerServices;
const reader = {
  lock: {
    state: 'reader',
    assertWriter: () => {
      throw new Error('read-only tab');
    },
  },
  activeDatabase: NAME,
} as unknown as WorkerServices;
const ctxOf = (services: WorkerServices): MethodContext => ({
  services,
  signal: new AbortController().signal,
  progress: () => undefined,
  throwIfCancelled: () => undefined,
});

let today = 0;
let parent = 0;
let child = 0;
let other = 0;
let sessionStart = 0;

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

const revlog = (id: number, cid: number, patch: Partial<RevlogEntry>): RevlogEntry => ({
  id,
  cid,
  ease: 3,
  ivl: 1,
  lastIvl: 0,
  factor: 2500,
  time: 5_000,
  type: 1,
  ...patch,
});

async function call<T>(method: string, params: unknown, services: WorkerServices = writer): Promise<T> {
  const fn = methods[method] ?? settingsMethods[method];
  if (!fn) throw new Error(`${method} is not registered`);
  return (await fn(params, ctxOf(services))) as T;
}

async function storedSettings(): Promise<Record<string, unknown>> {
  const db = await collectionDb(writer);
  return ((await db.get('meta', 'settings')) as { value: Record<string, unknown> } | undefined)?.value ?? {};
}

let cards: Card[] = [];

beforeEach(async () => {
  clock = NOW;
  globalThis.indexedDB = new IDBFactory();
  await openCollection(writer, { now: () => CREATED, timezoneOffset: () => OFFSET, randomUUID: () => 'id' });
  const db = await collectionDb(writer);
  const config = ((await db.get('meta', 'config')) as { value: CollectionConfig }).value;
  today = dayNumber(config, NOW, OFFSET);
  setMotivationEnv(env);
  parent = (await createDeck(writer, 'Parent', env)).id;
  child = (await createDeck(writer, 'Parent::Child', env)).id;
  other = (await createDeck(writer, 'Other', env)).id;
  const nowSeconds = Math.floor(NOW / 1000);
  cards = [
    card(1, { did: parent, type: 0, queue: 0, due: 1, ivl: 0 }), // new
    card(2, { did: parent, type: 2, queue: 2, due: today, ivl: 12 }), // young, due today
    card(3, { did: parent, type: 2, queue: -1, due: today + 3, ivl: 50 }), // suspended
    card(4, { did: child, type: 1, queue: 1, due: nowSeconds - 60, ivl: 0 }), // learning, due now
    card(5, { did: child, type: 2, queue: 2, due: today + 20, ivl: 30, fsrs: { s: 40, d: 5 } }), // mature
    card(6, { did: other, type: 2, queue: 2, due: today + 5, ivl: 21 }), // mature, other deck
  ];
  // Day start of the session: the scheduler day began at nextDayStart − 1 day.
  const dayStartMs = (nextDayStart(NOW, OFFSET, config.rollover) - 86_400) * 1000;
  sessionStart = NOW - 30 * 60_000;
  const entries = [
    revlog(sessionStart - 1_000, 2, { ivl: 5, lastIvl: 2 }), // before the session
    revlog(sessionStart + 1_000, 2, { ivl: 12, lastIvl: 5 }), // +7
    revlog(sessionStart + 2_000, 4, { type: 0, ivl: -600, lastIvl: 0, time: 3_000 }), // learning
    revlog(sessionStart + 3_000, 4, { type: 0, ease: 1, ivl: -60, lastIvl: -600, time: 2_000 }),
    revlog(sessionStart + 4_000, 6, { ivl: 21, lastIvl: 9 }), // other deck: outside the scope
    revlog(sessionStart + 5_000, 2, { type: 4, ease: 0, ivl: 20, lastIvl: 12 }), // manual: skipped
    revlog(dayStartMs - 3 * DAY_MS, 5, { ivl: 30, lastIvl: 15 }), // became mature 4 days ago
    revlog(dayStartMs - 9 * DAY_MS, 6, { ivl: 21, lastIvl: 10 }), // became mature 10 days ago
  ];
  const records = [
    stats(today, parent, { count: 5, byType: [2, 3, 0, 0, 0], introduced: 1 }),
    stats(today, child, { count: 3, byType: [0, 1, 1, 1, 0] }),
    // Counted days: today−8, then today−6…today−1 (and today): a missed day today−7 ends the first run.
    stats(today - 8, other, { count: 1, byType: [0, 1, 0, 0, 0] }),
    ...[1, 2, 3, 4, 5, 6].map((back) => stats(today - back, parent, { count: 2, byType: [0, 2, 0, 0, 0] })),
    // A day with only a manual entry does not count.
    stats(today - 12, parent, { count: 0, byType: [0, 0, 0, 0, 1] }),
  ];
  await runCommand(db, ['cards', 'dailyStats', 'revlog'], writer.lock, async (tx) => {
    const repo = createRepo(tx);
    for (const c of cards) await repo.put('cards', c);
    for (const r of records) await repo.put('dailyStats', r);
    for (const e of entries) await repo.put('revlog', e);
  });
});

afterEach(() => {
  setMotivationEnv(undefined);
  closeCollectionDb();
});

interface Today {
  enabled: boolean;
  day: number;
  done: { learn: number; review: number; new: number };
  remaining: { learn: number; review: number; new: number };
  state: string;
  streak: { current: number; best: number; restDays: number; paused: boolean };
}

describe('TC-254 motivation.today (API-027)', () => {
  it('gives done, remaining, the goal state and the streak', async () => {
    const result = await call<Today>('motivation.today', { now: NOW });
    expect(result).toEqual({
      enabled: true,
      day: today,
      done: { learn: 3, review: 5, new: 1 },
      remaining: { learn: 1, review: 1, new: 1 },
      state: 'goal',
      streak: { current: 7, best: 7, restDays: 1, paused: false },
    });
  });

  it('validates now', async () => {
    await expect(call('motivation.today', { now: 'x' })).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});

describe('TC-254 motivation.session (API-028, BR-074)', () => {
  it('summarises the session of the deck subtree and evaluates achievements', async () => {
    const result = await call<Record<string, unknown>>('motivation.session', { deckId: parent, since: sessionStart });
    expect(result).toMatchObject({
      enabled: true,
      answers: 3,
      timeMs: 10_000,
      reviewAnswers: 1,
      reviewCorrect: 1,
      intervalGainDays: 7,
    });
    // Two mature cards (firstMature) and a 7-day best streak (streak7) are unlocked now.
    expect(result.unlocked).toEqual([
      { id: 'firstMature', at: NOW },
      { id: 'streak7', at: NOW },
    ]);
  });

  it('refuses an unknown deck', async () => {
    await expect(call('motivation.session', { deckId: 999_999, since: 0 })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('TC-254 motivation.deck and motivation.forecast (API-029)', () => {
  it('counts the subtree by state and the cards matured in the last 7 days', async () => {
    expect(await call('motivation.deck', { deckId: parent, now: NOW })).toEqual({
      enabled: true,
      new: 1,
      learning: 1,
      young: 1,
      mature: 1,
      suspended: 1,
      maturedLast7Days: 1,
    });
  });

  it('forecasts the remembered cards of a scope as BR-075 computes them', async () => {
    const inScope = cards.filter((c) => [parent, child].includes(c.did));
    const decay = (c: Card): number => (c.fsrs ? (DEFAULT_PARAMS[20] ?? 0.5) : 0.5);
    const expected = expectedRemembered(inScope, decay, today, 30);
    expect(await call('motivation.forecast', { deckId: parent, now: NOW })).toEqual({ enabled: true, ...expected });
    const all = expectedRemembered(cards, decay, today, 90);
    expect(await call('motivation.forecast', { now: NOW, days: 90 })).toEqual({ enabled: true, ...all });
  });

  it('validates days', async () => {
    await expect(call('motivation.forecast', { now: NOW, days: 0 })).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});

describe('TC-254 motivation.achievements (API-030, BR-076)', () => {
  it('lists every achievement, unlocks once and keeps the first date', async () => {
    const first = await call<Array<{ id: string; unlockedAt: number | null }>>('motivation.achievements', { now: NOW });
    expect(first.map((a) => a.id)).toEqual([
      'firstMature',
      'mature100',
      'mature1000',
      'streak7',
      'streak30',
      'firstImport',
      'firstBackupFile',
    ]);
    expect(first.filter((a) => a.unlockedAt !== null).map((a) => [a.id, a.unlockedAt])).toEqual([
      ['firstMature', NOW],
      ['streak7', NOW],
    ]);
    expect(first.find((a) => a.id === 'mature100')).toMatchObject({ progress: { value: 2, target: 100 } });
    const later = await call<Array<{ id: string; unlockedAt: number | null }>>('motivation.achievements', {
      now: NOW + DAY_MS,
    });
    expect(later.find((a) => a.id === 'firstMature')?.unlockedAt).toBe(NOW);
    expect((await storedSettings()).achievements).toEqual({ firstMature: NOW, streak7: NOW });
  });

  it('writes nothing in a read-only tab', async () => {
    const list = await call<Array<{ id: string; unlockedAt: number | null }>>(
      'motivation.achievements',
      { now: NOW },
      reader,
    );
    expect(list.find((a) => a.id === 'firstMature')?.unlockedAt).toBe(NOW);
    const session = await call<{ unlocked: unknown[] }>(
      'motivation.session',
      { deckId: parent, since: sessionStart },
      reader,
    );
    expect(session.unlocked).toEqual([]);
    expect((await storedSettings()).achievements).toBeUndefined();
  });

  it('unlocks firstImport and firstBackupFile after import.run and backup.markSaved', async () => {
    await import('../../../src/worker/services/motivation');
    const responses: WorkerToMain[] = [];
    const waiting = new Map<string, () => void>();
    const dispatcher = createDispatcher({
      methods: { 'import.run': () => ({}), 'backup.markSaved': () => ({}), 'decks.tree': () => [] },
      services: writer,
      post: (message) => {
        responses.push(message);
        if ('id' in message) waiting.get(message.id)?.();
      },
    });
    const send = (id: string, method: string) =>
      new Promise<void>((resolve) => {
        waiting.set(id, resolve);
        dispatcher.handle({ id, method, params: {} });
      });
    clock = NOW + 1_000;
    await send('a', 'import.run');
    await send('b', 'decks.tree'); // runs after the hooks of the calls before it
    clock = NOW + 2_000;
    await send('c', 'backup.markSaved');
    await send('d', 'decks.tree');
    expect((await storedSettings()).achievements).toEqual({ firstImport: NOW + 1_000, firstBackupFile: NOW + 2_000 });
  });
});

describe('TC-254 motivation.pause (API-030, BR-073)', () => {
  it('pauses from tomorrow when today already counts, resumes, and stores day numbers', async () => {
    const paused = await call<Today['streak']>('motivation.pause', { paused: true, now: NOW });
    expect(paused).toMatchObject({ current: 7, paused: false });
    expect((await storedSettings()).motivationPauses).toEqual([{ from: today + 1 }]);
    const during = await call<Today>('motivation.today', { now: NOW + 2 * DAY_MS });
    expect(during.streak).toMatchObject({ current: 7, paused: true });
    const resumed = await call<Today['streak']>('motivation.pause', { paused: false, now: NOW + 3 * DAY_MS });
    expect(resumed).toMatchObject({ current: 7, paused: false });
    expect((await storedSettings()).motivationPauses).toEqual([{ from: today + 1, to: today + 3 }]);
  });

  it('pauses from today when today has no answer yet; resuming on the first day leaves nothing', async () => {
    await call('motivation.pause', { paused: true, now: NOW + DAY_MS });
    expect((await storedSettings()).motivationPauses).toEqual([{ from: today + 1 }]);
    await call('motivation.pause', { paused: false, now: NOW + DAY_MS });
    expect((await storedSettings()).motivationPauses).toEqual([]);
  });
});

describe('TC-254 the switch (FR-144, API-024)', () => {
  it('is on by default, can be turned off, and then nothing is evaluated or written', async () => {
    const before = await call<{ settings: { motivation: boolean } }>('settings.get', {});
    expect(before.settings.motivation).toBe(true);
    await call('settings.set', { settings: { motivation: false } });
    expect(await call('motivation.today', { now: NOW })).toEqual({ enabled: false });
    expect(await call('motivation.session', { deckId: parent, since: sessionStart })).toEqual({ enabled: false });
    expect(await call('motivation.achievements', { now: NOW })).toEqual([]);
    expect((await storedSettings()).achievements).toBeUndefined();
    await expect(call('settings.set', { settings: { motivation: 'no' } })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('keeps the stored unlocks and pauses when settings.set changes other keys', async () => {
    await call('motivation.achievements', { now: NOW });
    await call('motivation.pause', { paused: true, now: NOW });
    await call('settings.set', { settings: { theme: 'dark' } });
    const stored = await storedSettings();
    expect(stored.achievements).toEqual({ firstMature: NOW, streak7: NOW });
    expect(stored.motivationPauses).toEqual([{ from: today + 1 }]);
  });
});
