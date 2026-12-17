// Startup and writer lock (FR-002, FR-116, §9.5): waits for the worker's `ready`, opens the
// collection once as writer, offers the takeover to a tab that started read-only and shows the
// read-only banner in a tab that lost the lock.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { RecallError, toRecallError } from '../../shared/errors';
import type { LockState, Progress, WorkerEvent } from '../../shared/rpc';
import type { RpcClient } from './rpcClient';
import type { ToastStore } from './toastStore';

export type StartupPhase = 'disconnected' | 'starting' | 'ready' | 'failed';
/** What App renders: the startup or error screen, the takeover screen or the app frame. */
export type Screen = 'frame' | 'startup' | 'failed' | 'takeover' | 'app';

export interface LockStore {
  readonly phase: ReadonlySignal<StartupPhase>;
  readonly lock: ReadonlySignal<LockState | null>;
  readonly progress: ReadonlySignal<Progress | null>;
  readonly error: ReadonlySignal<RecallError | null>;
  readonly screen: ReadonlySignal<Screen>;
  /** The app is shown, but another tab holds the writer lock. */
  readonly readOnly: ReadonlySignal<boolean>;
  connect(rpc: RpcClient, deps: { toasts: ToastStore }): () => void;
  takeOver(): Promise<void>;
}

export function createLockStore(): LockStore {
  const phase = signal<StartupPhase>('disconnected');
  const lock = signal<LockState | null>(null);
  const progress = signal<Progress | null>(null);
  const error = signal<RecallError | null>(null);
  /** This tab has opened the collection as writer at least once. */
  const wasWriter = signal(false);
  let rpc: RpcClient | undefined;
  let toasts: ToastStore | undefined;
  let generation = 0;

  function fail(caught: unknown): void {
    error.value = toRecallError(caught);
    phase.value = 'failed';
  }

  async function openCollection(): Promise<void> {
    const own = generation;
    try {
      await rpc?.call('collection.open', {});
      if (own !== generation) return;
      wasWriter.value = true;
      phase.value = 'ready';
    } catch (caught) {
      if (own === generation) fail(caught);
    }
  }

  function onEvent(event: WorkerEvent): void {
    switch (event.event) {
      case 'startup-progress':
        progress.value = event.migration;
        return;
      case 'startup-failed':
        fail(new RecallError(event.error.code, event.error.message, event.error.details));
        return;
      case 'lock':
        lock.value = event.state;
        return;
      case 'ready':
        generation += 1;
        lock.value = event.lock;
        progress.value = null;
        if (event.lock === 'writer') void openCollection();
        else phase.value = 'ready';
    }
  }

  function restarting(): void {
    generation += 1;
    phase.value = 'starting';
    progress.value = null;
    toasts?.push({ kind: 'info', messageKey: 'app.workerRestarted' });
  }

  return {
    phase: computed(() => phase.value),
    lock: computed(() => lock.value),
    progress: computed(() => progress.value),
    error: computed(() => error.value),
    screen: computed<Screen>(() => {
      switch (phase.value) {
        case 'disconnected':
          return 'frame';
        case 'starting':
          return 'startup';
        case 'failed':
          return 'failed';
        case 'ready':
          return lock.value === 'read-only' && !wasWriter.value ? 'takeover' : 'app';
      }
    }),
    readOnly: computed(() => phase.value === 'ready' && wasWriter.value && lock.value === 'read-only'),
    connect(client, deps) {
      rpc = client;
      toasts = deps.toasts;
      phase.value = 'starting';
      const offEvent = client.onEvent(onEvent);
      const offRestart = client.onRestart(restarting);
      return () => {
        offEvent();
        offRestart();
      };
    },
    async takeOver() {
      if (!rpc) return;
      const before = phase.value;
      phase.value = 'starting';
      try {
        // The worker answers, then resolves and prepares the collection as writer and sends
        // `ready` again (src/worker/main.ts); onEvent opens the collection then.
        await rpc.call('lock.takeOver');
      } catch (caught) {
        if (phase.peek() === 'starting') phase.value = before;
        toasts?.reportError(caught);
      }
    },
  };
}

let shared: LockStore | undefined;
/** The app's lock store (created on first use). */
export function lockStore(): LockStore {
  shared ??= createLockStore();
  return shared;
}
