// Async status for store loads (§7.13 rule 6): idle → loading → idle | error, latest request wins.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { toRecallError, type RecallError } from '../../shared/errors';
import { latestWins } from './rpcClient';

export type AsyncStatus = 'idle' | 'loading' | 'error';

export interface AsyncState<T> {
  readonly status: ReadonlySignal<AsyncStatus>;
  readonly value: ReadonlySignal<T>;
  readonly error: ReadonlySignal<RecallError | null>;
  /** Starts a load; an earlier load still running is aborted and its outcome ignored. */
  run(load: (signal: AbortSignal) => Promise<T>): Promise<void>;
}

export function createAsync<T>(): AsyncState<T | undefined>;
export function createAsync<T>(initial: T): AsyncState<T>;
export function createAsync<T>(initial?: T): AsyncState<T | undefined> {
  const status = signal<AsyncStatus>('idle');
  const value = signal<T | undefined>(initial);
  const error = signal<RecallError | null>(null);
  const latest = latestWins<T | undefined>();

  return {
    status: computed(() => status.value),
    value: computed(() => value.value),
    error: computed(() => error.value),
    async run(load) {
      status.value = 'loading';
      try {
        const result = await latest(load);
        if (!result.current) return;
        value.value = result.value;
        error.value = null;
        status.value = 'idle';
      } catch (caught) {
        error.value = toRecallError(caught);
        status.value = 'error';
      }
    },
  };
}
