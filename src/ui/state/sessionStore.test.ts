// TC-212 (AC-IU-022-2; FR-069, FR-071, FR-072, FR-073, FR-113): the session store moves through
// front → back → front … → waiting → done, updates the counts after every answer, sends the time
// from showing the front to the rating, waits for learning cards and holds back app updates.
import { describe, expect, it, vi } from 'vitest';
import type { RenderedCard } from '../../domain/template/types';
import type { RpcClient } from './rpcClient';
import { createSessionStore, type SessionEnv } from './sessionStore';

const front = (cardId: number): RenderedCard => ({
  cardId,
  side: 'front',
  html: `front ${String(cardId)}`,
  css: '',
  bodyClasses: ['card'],
  audio: [],
  nextIntervals: ['<1m', '6m', '1d', '4d'],
});
const back = (cardId: number): RenderedCard => ({ ...front(cardId), side: 'back', html: `back ${String(cardId)}` });
const counts = (n: number, l: number, r: number) => ({ new: n, learn: l, review: r });

type Handler = (params: unknown) => unknown;

function fakeRpc(handlers: Record<string, Handler | undefined>) {
  const calls: Array<{ method: string; params: unknown }> = [];
  const rpc: RpcClient = {
    call<T>(method: string, params?: unknown): Promise<T> {
      calls.push({ method, params });
      const handler = handlers[method];
      if (!handler) return Promise.reject(new Error(`unexpected ${method}`));
      try {
        return Promise.resolve(handler(params) as T);
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  return { rpc, calls, methods: () => calls.map((c) => c.method) };
}

function fakeEnv() {
  let now = 1_000_000;
  const timers: Array<{ at: number; fn: () => void; cancelled: boolean }> = [];
  const env: SessionEnv = {
    now: () => now,
    setTimer(fn, ms) {
      const timer = { at: now + ms, fn, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
  };
  return {
    env,
    advance(ms: number) {
      now += ms;
      for (const timer of timers.filter((t) => !t.cancelled && t.at <= now)) {
        timer.cancelled = true;
        timer.fn();
      }
    },
    pending: () => timers.filter((t) => !t.cancelled).length,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('TC-212 session store', () => {
  it('goes front → back → next front, with counts after every answer and the measured time', async () => {
    const clock = fakeEnv();
    const answers: unknown[] = [];
    const rpc = fakeRpc({
      'study.start': () => ({ sessionId: 's1', counts: counts(2, 0, 1), card: front(1) }),
      'render.card': (p) => back((p as { cardId: number }).cardId),
      'study.answer': (p) => {
        answers.push(p);
        return answers.length === 1
          ? { counts: counts(1, 1, 1), next: front(2) }
          : { counts: counts(0, 1, 1), next: null, waitUntil: 1_069_500 };
      },
      'study.next': () => ({ counts: counts(0, 1, 1), next: front(1) }),
      'undo.peek': () => ({ label: 'study.answer' }),
    });
    const release = vi.fn();
    const store = createSessionStore(rpc.rpc, 12, { env: clock.env, registerBlocker: () => release });
    expect(store.phase.value).toEqual({ name: 'loading' });
    await store.start();
    expect(store.phase.value).toMatchObject({ name: 'front', card: { cardId: 1 } });
    expect(store.counts.value).toEqual(counts(2, 0, 1));

    clock.advance(4_000);
    await store.reveal();
    expect(store.phase.value).toMatchObject({ name: 'back', card: { cardId: 1 }, back: { html: 'back 1' } });
    expect(rpc.calls.find((c) => c.method === 'render.card')?.params).toEqual({ cardId: 1, side: 'back' });
    clock.advance(2_500);
    await store.answer(3);
    expect(answers[0]).toEqual({ sessionId: 's1', cardId: 1, rating: 3, timeMs: 6_500 });
    expect(store.phase.value).toMatchObject({ name: 'front', card: { cardId: 2 } });
    expect(store.counts.value).toEqual(counts(1, 1, 1));
    expect(store.undoLabel.value).toBe('study.answer');

    // The timer restarts when the next front is shown.
    clock.advance(3_000);
    await store.reveal('typed answer');
    expect(rpc.calls.filter((c) => c.method === 'render.card')[1]?.params).toEqual({
      cardId: 2,
      side: 'back',
      typed: 'typed answer',
    });
    await store.answer(1);
    expect(answers[1]).toMatchObject({ cardId: 2, rating: 1, timeMs: 3_000 });

    // Only a learning card is left: wait, then show it when due.
    expect(store.phase.value).toEqual({ name: 'waiting', until: 1_069_500 });
    expect(store.counts.value).toEqual(counts(0, 1, 1));
    expect(release).not.toHaveBeenCalled();
    clock.advance(59_999);
    expect(rpc.methods()).not.toContain('study.next');
    clock.advance(1);
    await flush();
    expect(rpc.calls.find((c) => c.method === 'study.next')?.params).toEqual({ sessionId: 's1' });
    expect(store.phase.value).toMatchObject({ name: 'front', card: { cardId: 1 } });
    store.dispose();
    expect(release).toHaveBeenCalledTimes(1);
    expect(clock.pending()).toBe(0);
  });

  it('ends in done, releases the update blocker and ignores a second answer while one runs', async () => {
    const clock = fakeEnv();
    let resolveAnswer: (value: unknown) => void = () => undefined;
    const rpc = fakeRpc({
      'study.start': () => ({ sessionId: 's2', counts: counts(1, 0, 0), card: front(5) }),
      'render.card': () => back(5),
      'study.answer': () => new Promise((resolve) => (resolveAnswer = resolve)),
      'undo.peek': () => null,
    });
    const release = vi.fn();
    const blocker = vi.fn(() => release);
    const store = createSessionStore(rpc.rpc, 1, { env: clock.env, registerBlocker: blocker });
    await store.start();
    expect(blocker).toHaveBeenCalledTimes(1);
    await store.reveal();
    const first = store.answer(4);
    expect(store.busy.value).toBe(true);
    void store.answer(4);
    resolveAnswer({ counts: counts(0, 0, 0), next: null });
    await first;
    expect(rpc.methods().filter((m) => m === 'study.answer')).toHaveLength(1);
    expect(store.phase.value).toEqual({ name: 'done' });
    expect(store.busy.value).toBe(false);
    expect(release).toHaveBeenCalledTimes(1);
    store.dispose();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('a failed answer keeps the back and offers a retry', async () => {
    const clock = fakeEnv();
    let fail = true;
    const rpc = fakeRpc({
      'study.start': () => ({ sessionId: 's3', counts: counts(1, 0, 0), card: front(7) }),
      'render.card': () => back(7),
      'study.answer': () => {
        if (fail) throw new Error('disk full');
        return { counts: counts(0, 0, 0), next: null };
      },
      'undo.peek': () => null,
    });
    const reportError = vi.fn<(error: unknown, retry?: () => Promise<void>) => void>();
    const store = createSessionStore(rpc.rpc, 1, {
      env: clock.env,
      registerBlocker: () => () => undefined,
      reportError,
    });
    await store.start();
    await store.reveal();
    await store.answer(2);
    expect(store.phase.value).toMatchObject({ name: 'back' });
    expect(reportError).toHaveBeenCalledTimes(1);
    fail = false;
    await reportError.mock.calls[0]?.[1]?.();
    await flush();
    expect(store.phase.value).toEqual({ name: 'done' });
  });

  it('bury, suspend, flag, mark and undo call the actions and restart where the queue changes', async () => {
    const clock = fakeEnv();
    let started = 0;
    const rpc = fakeRpc({
      'study.start': () => {
        started += 1;
        return { sessionId: `s${String(started)}`, counts: counts(3, 0, 0), card: front(10 + started) };
      },
      'search.run': () => ({ total: 1, rows: [{ id: 11, nid: 99 }] }),
      'study.bury': () => ({ changed: 1 }),
      'study.suspend': () => ({ changed: 1 }),
      'study.flag': () => ({ changed: 1 }),
      'study.mark': () => ({ changed: 1 }),
      undo: () => ({ label: 'study.suspend', restoredCard: 12 }),
      'undo.peek': () => ({ label: 'study.bury' }),
    });
    const store = createSessionStore(rpc.rpc, 1, { env: clock.env, registerBlocker: () => () => undefined });
    await store.start();
    await store.bury('card');
    expect(rpc.calls.find((c) => c.method === 'study.bury')?.params).toEqual({ cardId: 11 });
    expect(started).toBe(2);
    expect(store.phase.value).toMatchObject({ name: 'front', card: { cardId: 12 } });
    await store.suspend('note');
    expect(rpc.calls.find((c) => c.method === 'search.run')?.params).toMatchObject({ query: 'cid:12' });
    expect(rpc.calls.find((c) => c.method === 'study.suspend')?.params).toEqual({ noteId: 99 });
    expect(started).toBe(3);
    await store.flag(3);
    expect(rpc.calls.find((c) => c.method === 'study.flag')?.params).toEqual({ cardId: 13, flag: 3 });
    await store.mark();
    expect(rpc.calls.find((c) => c.method === 'study.mark')?.params).toEqual({ cardId: 13 });
    expect(started).toBe(3);
    await store.undo();
    expect(rpc.methods()).toContain('undo');
    expect(started).toBe(4);
    expect(store.undoLabel.value).toBe('study.bury');
  });

  it('starts in done for a deck with nothing to study and in waiting when only learning cards wait', async () => {
    const clock = fakeEnv();
    const rpc = fakeRpc({
      'study.start': () => ({ sessionId: 's', counts: counts(0, 0, 0), card: null }),
      'undo.peek': () => null,
    });
    const release = vi.fn();
    const store = createSessionStore(rpc.rpc, 1, { env: clock.env, registerBlocker: () => release });
    await store.start();
    expect(store.phase.value).toEqual({ name: 'done' });
    expect(release).toHaveBeenCalledTimes(1);

    const waiting = fakeRpc({
      'study.start': () => ({ sessionId: 's', counts: counts(0, 1, 0), card: null, waitUntil: 1_000_000 + 5_000 }),
      'undo.peek': () => null,
    });
    const other = createSessionStore(waiting.rpc, 1, { env: clock.env, registerBlocker: () => () => undefined });
    await other.start();
    expect(other.phase.value).toMatchObject({ name: 'waiting' });
    other.dispose();
  });

  it('reports a failed start as an error phase', async () => {
    const rpc = fakeRpc({
      'study.start': () => {
        throw new Error('no deck');
      },
    });
    const store = createSessionStore(rpc.rpc, 1, { env: fakeEnv().env, registerBlocker: () => () => undefined });
    await store.start();
    expect(store.phase.value).toEqual({ name: 'error' });
  });
});
