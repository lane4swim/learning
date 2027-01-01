// IU-054 (FR-138, FR-139, FR-144, API-027, API-030): the motivation store keeps today's goal and
// streak as read-only signals, refreshes latest-wins, is empty while the switch is off, and the
// settings store carries the switch.
import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import type { MotivationToday } from '../../worker/services/motivation';
import { createI18n } from '../i18n';
import { createMotivationStore } from './motivationStore';
import type { RpcClient } from './rpcClient';
import { createSettingsStore } from './settingsStore';

const NOW = 1_800_000_000_000;

const TODAY: MotivationToday = {
  enabled: true,
  day: 200,
  done: { learn: 1, review: 3, new: 0 },
  remaining: { learn: 1, review: 1, new: 2 },
  state: 'goal',
  streak: { current: 4, best: 9, restDays: 1, paused: false },
};

function rpcOf(answer: (method: string, params: unknown) => unknown) {
  const calls: Array<[string, unknown]> = [];
  const rpc: RpcClient = {
    call: <T>(method: string, params?: unknown) => {
      calls.push([method, params]);
      return Promise.resolve(answer(method, params)).then((v) => v as T);
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  return { rpc, calls };
}

describe('motivationStore', () => {
  it('loads today with the clock it was given and derives the dot shares', async () => {
    const { rpc, calls } = rpcOf(() => TODAY);
    const store = createMotivationStore({ enabled: signal(true), now: () => NOW });
    expect(store.today.value).toBeNull();
    await store.refresh(rpc);
    expect(calls).toEqual([['motivation.today', { now: NOW }]]);
    expect(store.today.value).toEqual(TODAY);
    expect(store.goal.value?.shares).toEqual({ learn: 0.5, review: 0.75, new: 0 });
  });

  it('keeps only the latest answer', async () => {
    let release: ((v: unknown) => void) | undefined;
    const slow = new Promise((resolve) => {
      release = resolve;
    });
    let first = true;
    const { rpc } = rpcOf(() => {
      if (first) {
        first = false;
        return slow.then(() => ({ ...TODAY, day: 1 }));
      }
      return { ...TODAY, day: 2 };
    });
    const store = createMotivationStore({ enabled: signal(true), now: () => NOW });
    const a = store.refresh(rpc);
    await store.refresh(rpc);
    release?.(undefined);
    await a;
    expect(store.today.value?.day).toBe(2);
  });

  it('is empty while the switch is off and asks the worker nothing', async () => {
    const enabled = signal(true);
    const { rpc, calls } = rpcOf(() => TODAY);
    const store = createMotivationStore({ enabled, now: () => NOW });
    await store.refresh(rpc);
    enabled.value = false;
    expect(store.today.value).toBeNull();
    expect(store.goal.value).toBeNull();
    await store.refresh(rpc);
    expect(calls).toHaveLength(1);
  });

  it('is empty when the worker reports the switch off', async () => {
    const { rpc } = rpcOf(() => ({ enabled: false }));
    const store = createMotivationStore({ enabled: signal(true), now: () => NOW });
    await store.refresh(rpc);
    expect(store.today.value).toBeNull();
  });

  it('pauses and resumes the streak, then reloads today', async () => {
    const { rpc, calls } = rpcOf((method) =>
      method === 'motivation.pause' ? TODAY.streak : { ...TODAY, streak: { ...TODAY.streak, paused: true } },
    );
    const store = createMotivationStore({ enabled: signal(true), now: () => NOW });
    await store.setPaused(rpc, true);
    expect(calls).toEqual([
      ['motivation.pause', { paused: true, now: NOW }],
      ['motivation.today', { now: NOW }],
    ]);
    expect(store.today.value?.streak.paused).toBe(true);
  });

  it('keeps the last value when a refresh fails', async () => {
    let fail = false;
    const { rpc } = rpcOf(() => (fail ? Promise.reject(new Error('down')) : TODAY));
    const store = createMotivationStore({ enabled: signal(true), now: () => NOW });
    await store.refresh(rpc);
    fail = true;
    await store.refresh(rpc);
    expect(store.today.value).toEqual(TODAY);
  });
});

describe('settingsStore motivation switch (FR-144)', () => {
  const OPTIONS = {
    rollover: 4,
    learnAheadMinutes: 20,
    timeboxMinutes: 0,
    showIntervals: true,
    showRemaining: true,
    fsrs: false,
  };

  function settingsRpc(motivation: boolean, failSet = false) {
    let current = { settings: { theme: 'system', language: 'auto', motivation }, options: OPTIONS };
    return rpcOf((method, params) => {
      if (method === 'settings.set') {
        if (failSet) return Promise.reject(new Error('read-only'));
        const change = params as { settings: object };
        current = { ...current, settings: { ...current.settings, ...change.settings } };
      }
      return structuredClone(current);
    });
  }

  const newStore = () =>
    createSettingsStore({
      root: document.createElement('html'),
      i18n: createI18n({ languages: ['en'] }),
      media: null,
      storage: null,
    });

  it('is on before loading and follows the stored value', async () => {
    const store = newStore();
    expect(store.motivation.value).toBe(true);
    await store.load(settingsRpc(false).rpc);
    expect(store.motivation.value).toBe(false);
  });

  it('saves the switch and rolls back when saving fails', async () => {
    const store = newStore();
    const ok = settingsRpc(true);
    await store.load(ok.rpc);
    await store.setMotivation(false);
    expect(ok.calls.at(-1)).toEqual(['settings.set', { settings: { motivation: false } }]);
    expect(store.motivation.value).toBe(false);
    const failing = newStore();
    await failing.load(settingsRpc(true, true).rpc);
    await expect(failing.setMotivation(false)).rejects.toThrow('read-only');
    expect(failing.motivation.value).toBe(true);
  });
});
