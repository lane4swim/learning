// TC-237 (AC-IU-052-1; FR-120…FR-124, API-024, §8.4 ENT-Settings): settings.get returns the app
// settings and the collection options with defaults; settings.set validates and persists partial
// changes; a changed learn-ahead limit and next-day hour reach the queue; the settings travel with
// a backup. Plan IU-052.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { methods } from '../../../src/worker/rpc/methods/settings';
import type { MethodContext } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { loadCounts } from '../../../src/worker/services/queue';
import { createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';
import { call as ioCall, ctxFor, fileOf, newProfile } from '../restore/helpers';
import {
  NOON,
  cardOf,
  clock,
  config,
  dayAt,
  freshCollection,
  note,
  notetype,
  seed,
  servicesFor,
} from '../study/helpers';

const services = servicesFor('recall-settings');

const context = (s = services): MethodContext => ({
  services: s,
  signal: new AbortController().signal,
  progress: () => undefined,
  throwIfCancelled: () => undefined,
});

function call<T>(name: string, params: unknown, ctx = context()): Promise<T> {
  const method = methods[name];
  if (!method) throw new Error(`${name} is not registered`);
  return Promise.resolve().then(() => method(params, ctx) as T);
}

interface SettingsState {
  settings: { theme: string; language: string; motivation: boolean };
  options: {
    rollover: number;
    learnAheadMinutes: number;
    timeboxMinutes: number;
    showIntervals: boolean;
    showRemaining: boolean;
    fsrs: boolean;
  };
}

const DEFAULTS: SettingsState = {
  settings: { theme: 'system', language: 'auto', motivation: true },
  options: {
    rollover: 4,
    learnAheadMinutes: 20,
    timeboxMinutes: 0,
    showIntervals: true,
    showRemaining: true,
    fsrs: false,
  },
};

beforeEach(async () => {
  await freshCollection(services);
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-237 settings.get / settings.set (AC-IU-052-1)', () => {
  it('returns the defaults of a new collection', async () => {
    await expect(call('settings.get', {})).resolves.toEqual(DEFAULTS);
  });

  it('persists partial changes in the settings record and the collection config', async () => {
    const result = await call<SettingsState>('settings.set', {
      settings: { theme: 'dark' },
      options: { learnAheadMinutes: 5, timeboxMinutes: 15, showIntervals: false },
    });
    const expected = {
      settings: { theme: 'dark', language: 'auto', motivation: true },
      options: { ...DEFAULTS.options, learnAheadMinutes: 5, timeboxMinutes: 15, showIntervals: false },
    };
    expect(result).toEqual(expected);
    await expect(call('settings.get', {})).resolves.toEqual(expected);
    const stored = await config(services);
    expect(stored).toMatchObject({ collapseTime: 300, timeLim: 900, estTimes: false, dueCounts: true, rollover: 4 });
    await call('settings.set', { settings: { language: 'de' }, options: { showRemaining: false, rollover: 6 } });
    await expect(call('settings.get', {})).resolves.toEqual({
      settings: { theme: 'dark', language: 'de', motivation: true },
      options: { ...expected.options, showRemaining: false, rollover: 6 },
    });
  });

  it('keeps unknown keys already in the stored settings', async () => {
    const db = await collectionDb(services);
    await runCommand(db, ['meta'], services.lock, async (tx) => {
      await createRepo(tx).put('meta', { key: 'settings', value: { futureKey: [1, 2] } });
    });
    await call('settings.set', { settings: { theme: 'light' } });
    const record = (await db.get('meta', 'settings')) as { value: Record<string, unknown> };
    expect(record.value).toEqual({ futureKey: [1, 2], theme: 'light' });
  });

  it('refuses unknown keys, wrong types and out-of-range values with VALIDATION and changes nothing', async () => {
    const refused = [
      { settings: { theme: 'blue' } },
      { settings: { language: 'fr' } },
      { settings: { colour: 'red' } },
      { options: { rollover: 24 } },
      { options: { rollover: 1.5 } },
      { options: { learnAheadMinutes: -1 } },
      { options: { learnAheadMinutes: 1441 } },
      { options: { timeboxMinutes: 2000 } },
      { options: { showIntervals: 'yes' } },
      { options: { fsrs: true } },
      { options: { unknown: 1 } },
      { other: {} },
      'settings',
    ];
    for (const params of refused) {
      await expect(call('settings.set', params), JSON.stringify(params)).rejects.toMatchObject({ code: 'VALIDATION' });
    }
    await expect(call('settings.get', {})).resolves.toEqual(DEFAULTS);
  });

  it('a changed learn-ahead limit and next-day hour reach the queue', async () => {
    const basic = (await notetype(services, 'Basic')).id;
    const today = await dayAt(services, NOON);
    // NOON is 12:00 UTC (offset 0): a learning card due at 12:10 and a review card due today.
    await seed(services, {
      notes: [note(1, basic, ['learning', 'a']), note(2, basic, ['review', 'b'])],
      cards: [cardOf(11, 1, 1, 'learn', NOON / 1000 + 600), cardOf(12, 2, 1, 'review', today)],
    });
    const at = (ms: number) => clock(ms).env;
    expect(await loadCounts(services, 1, at(NOON))).toMatchObject({ learn: 1, review: 1 });

    await call('settings.set', { options: { learnAheadMinutes: 0 } });
    expect(await loadCounts(services, 1, at(NOON))).toMatchObject({ learn: 0 });

    // At 11:00 the day has started at 04:00; with the next day starting at 12:00, 11:00 still
    // belongs to the previous day, so the review card is not due yet.
    const eleven = NOON - 3_600_000;
    expect(await loadCounts(services, 1, at(eleven))).toMatchObject({ review: 1 });
    await call('settings.set', { options: { rollover: 12 } });
    expect(await loadCounts(services, 1, at(eleven))).toMatchObject({ review: 0 });
  });

  it('the settings and options travel with a backup and come back with a restore', async () => {
    const profile = await newProfile();
    const ctx = ctxFor(profile.services);
    await call('settings.set', { settings: { theme: 'dark', language: 'de' }, options: { timeboxMinutes: 10 } }, ctx);
    const exported = await ioCall<{ blob: Blob }>('export.run', { kind: 'backup' }, ctx);
    await call('settings.set', { settings: { theme: 'light', language: 'en' }, options: { timeboxMinutes: 0 } }, ctx);
    const bytes = new Uint8Array(await exported.blob.arrayBuffer());
    await ioCall('import.run', { kind: 'backup', file: fileOf(bytes) }, ctx);
    const restored = await call<SettingsState>('settings.get', {}, ctx);
    expect(restored.settings).toEqual({ theme: 'dark', language: 'de', motivation: true });
    expect(restored.options.timeboxMinutes).toBe(10);
  });
});
