// Review session (SCR-004; FR-069…FR-077, FR-113, ADR-010): phases loading → front → back →
// front … → waiting → done, the counts, and the review actions. An answer is shown as done only
// after the worker reports its transaction complete (FR-003). The answer time runs from showing
// the front to the rating (FR-071). The session holds back app updates until it ends (FR-113).
// Values are replaced, never mutated.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import type { Counts } from '../../domain/scheduler/queue';
import type { RenderedCard } from '../../domain/template/types';
import type { RpcClient } from './rpcClient';
import { registerUpdateBlocker } from './updateStore';

export type Rating = 1 | 2 | 3 | 4;
export type Scope = 'card' | 'note';

export type SessionPhase =
  | { name: 'loading' }
  | { name: 'front'; card: RenderedCard }
  | { name: 'back'; card: RenderedCard; back: RenderedCard }
  /** Only learning cards are left; the next one is due at `until` (epoch ms, FR-073). */
  | { name: 'waiting'; until: number }
  | { name: 'done' }
  | { name: 'error' };

export interface SessionEnv {
  now: () => number;
  /** Runs `fn` after `ms`; returns a function that cancels it. */
  setTimer: (fn: () => void, ms: number) => () => void;
}

export interface SessionStoreOptions {
  env?: SessionEnv;
  /** Reports a failed command; `retry` repeats it (answers: "save failed" toast with retry). */
  reportError?: (error: unknown, retry?: () => Promise<void>) => void;
  registerBlocker?: () => () => void;
}

export interface SessionStore {
  readonly phase: ReadonlySignal<SessionPhase>;
  readonly counts: ReadonlySignal<Counts | null>;
  /** Full name of the studied deck, from study.start (null until it answers). */
  readonly deckName: ReadonlySignal<string | null>;
  /** A command is running; further commands are ignored until it ends. */
  readonly busy: ReadonlySignal<boolean>;
  /** The label of the command `undo` would revert (an RPC method name), or null. */
  readonly undoLabel: ReadonlySignal<string | null>;
  start(): Promise<void>;
  reveal(typed?: string): Promise<void>;
  answer(rating: Rating): Promise<void>;
  bury(scope: Scope): Promise<void>;
  suspend(scope: Scope): Promise<void>;
  flag(flag: number): Promise<void>;
  mark(): Promise<void>;
  undo(): Promise<void>;
  /** The note of the current card (for note actions and the edit link). */
  noteId(): Promise<number | null>;
  dispose(): void;
}

interface Start {
  sessionId: string;
  deckName: string;
  counts: Counts;
  card: RenderedCard | null;
  waitUntil?: number;
}

interface Step {
  counts: Counts;
  next: RenderedCard | null;
  waitUntil?: number;
}

const browserEnv: SessionEnv = {
  now: () => Date.now(),
  setTimer(fn, ms) {
    const handle = setTimeout(fn, ms);
    return () => {
      clearTimeout(handle);
    };
  },
};

export function createSessionStore(rpc: RpcClient, deckId: number, options: SessionStoreOptions = {}): SessionStore {
  const env = options.env ?? browserEnv;
  const report = options.reportError ?? (() => undefined);
  const block = options.registerBlocker ?? registerUpdateBlocker;
  const phase = signal<SessionPhase>({ name: 'loading' });
  const counts = signal<Counts | null>(null);
  const deckName = signal<string | null>(null);
  const busy = signal(false);
  const undoLabel = signal<string | null>(null);
  let sessionId = '';
  let shownAt = 0;
  let release: (() => void) | null = null;
  let cancelTimer: (() => void) | null = null;
  let disposed = false;
  let peeks = 0;
  const notes = new Map<number, number>();

  function holdUpdates(): void {
    release ??= block();
  }
  function releaseUpdates(): void {
    release?.();
    release = null;
  }
  function stopTimer(): void {
    cancelTimer?.();
    cancelTimer = null;
  }

  function show(step: Step): void {
    stopTimer();
    counts.value = step.counts;
    if (step.next) {
      holdUpdates();
      shownAt = env.now();
      phase.value = { name: 'front', card: step.next };
    } else if (step.waitUntil !== undefined) {
      holdUpdates();
      const until = step.waitUntil;
      phase.value = { name: 'waiting', until };
      cancelTimer = env.setTimer(
        () => {
          cancelTimer = null;
          void next();
        },
        Math.max(0, until - env.now()),
      );
    } else {
      phase.value = { name: 'done' };
      releaseUpdates();
    }
  }

  /** Updates the undo label in the background: the next command need not wait for it. */
  async function refreshUndo(): Promise<void> {
    peeks += 1;
    const peek = peeks;
    let label: string | null = null;
    try {
      label = (await rpc.call<{ label: string } | null>('undo.peek'))?.label ?? null;
    } catch {
      label = null;
    }
    // Only the latest answer counts: an earlier reply arriving late must not overwrite it.
    if (peek === peeks) undoLabel.value = label;
  }

  async function next(): Promise<void> {
    if (disposed) return;
    try {
      show(await rpc.call<Step>('study.next', { sessionId }));
    } catch (error) {
      report(error);
    }
  }

  /** Runs one command at a time; a command that arrives meanwhile is dropped. */
  async function exclusive(task: () => Promise<void>): Promise<void> {
    if (busy.value || disposed) return;
    busy.value = true;
    try {
      await task();
    } finally {
      busy.value = false;
    }
  }

  async function restart(): Promise<void> {
    const started = await rpc.call<Start>('study.start', { deckId });
    sessionId = started.sessionId;
    deckName.value = started.deckName;
    show({
      counts: started.counts,
      next: started.card,
      ...(started.waitUntil === undefined ? {} : { waitUntil: started.waitUntil }),
    });
    void refreshUndo();
  }

  function currentCardId(): number | null {
    const current = phase.value;
    return current.name === 'front' || current.name === 'back' ? current.card.cardId : null;
  }

  async function noteId(): Promise<number | null> {
    const cardId = currentCardId();
    if (cardId === null) return null;
    const known = notes.get(cardId);
    if (known !== undefined) return known;
    const result = await rpc.call<{ rows: Array<{ nid: number }> }>('search.run', {
      query: `cid:${String(cardId)}`,
      limit: 1,
    });
    const nid = result.rows[0]?.nid ?? null;
    if (nid !== null) notes.set(cardId, nid);
    return nid;
  }

  async function target(scope: Scope): Promise<{ cardId: number } | { noteId: number } | null> {
    const cardId = currentCardId();
    if (cardId === null) return null;
    if (scope === 'card') return { cardId };
    const nid = await noteId();
    return nid === null ? null : { noteId: nid };
  }

  /** bury/suspend: the card leaves the queue, so the session is built again. */
  function removeFromQueue(method: 'study.bury' | 'study.suspend', scope: Scope): Promise<void> {
    return exclusive(async () => {
      try {
        const what = await target(scope);
        if (!what) return;
        await rpc.call(method, what);
        await restart();
      } catch (error) {
        report(error);
      }
    });
  }

  async function sendAnswer(rating: Rating, cardId: number, timeMs: number): Promise<void> {
    try {
      show(await rpc.call<Step>('study.answer', { sessionId, cardId, rating, timeMs }));
      void refreshUndo();
    } catch (error) {
      report(error, () => exclusive(() => sendAnswer(rating, cardId, timeMs)));
    }
  }

  return {
    phase: computed(() => phase.value),
    counts: computed(() => counts.value),
    deckName: computed(() => deckName.value),
    busy: computed(() => busy.value),
    undoLabel: computed(() => undoLabel.value),
    start: () =>
      exclusive(async () => {
        phase.value = { name: 'loading' };
        holdUpdates();
        try {
          await restart();
        } catch (error) {
          phase.value = { name: 'error' };
          releaseUpdates();
          report(error);
        }
      }),
    reveal: (typed) =>
      exclusive(async () => {
        const current = phase.value;
        if (current.name !== 'front' || current.card.cardId === null) return;
        try {
          const back = await rpc.call<RenderedCard>('render.card', {
            cardId: current.card.cardId,
            side: 'back',
            ...(typed === undefined ? {} : { typed }),
          });
          if (phase.value === current) phase.value = { name: 'back', card: current.card, back };
        } catch (error) {
          report(error);
        }
      }),
    answer: (rating) =>
      exclusive(async () => {
        const current = phase.value;
        if (current.name !== 'back' || current.card.cardId === null) return;
        await sendAnswer(rating, current.card.cardId, Math.max(0, env.now() - shownAt));
      }),
    bury: (scope) => removeFromQueue('study.bury', scope),
    suspend: (scope) => removeFromQueue('study.suspend', scope),
    flag: (flag) =>
      exclusive(async () => {
        const cardId = currentCardId();
        if (cardId === null) return;
        try {
          await rpc.call('study.flag', { cardId, flag });
          void refreshUndo();
        } catch (error) {
          report(error);
        }
      }),
    mark: () =>
      exclusive(async () => {
        const cardId = currentCardId();
        if (cardId === null) return;
        try {
          await rpc.call('study.mark', { cardId });
          void refreshUndo();
        } catch (error) {
          report(error);
        }
      }),
    undo: () =>
      exclusive(async () => {
        try {
          const undone = await rpc.call<{ label: string } | null>('undo');
          if (!undone) {
            undoLabel.value = null;
            return;
          }
          // The undone change can put a card back into the queue: build the session again. The
          // queue order is deterministic, so an undone answer shows its card first again.
          notes.clear();
          await restart();
        } catch (error) {
          report(error);
        }
      }),
    noteId,
    dispose() {
      disposed = true;
      stopTimer();
      releaseUpdates();
    },
  };
}
