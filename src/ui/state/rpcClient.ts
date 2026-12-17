// RPC client for UI code (§7.13, ADR-010): wraps the low-level WorkerClient, restarts the worker
// after a crash (pending calls fail with INTERNAL) and offers latest-wins for reloading views.
// Views reach it only through RpcContext, so tests can inject a double.
import { RecallError } from '../../shared/errors';
import type { WorkerEvent } from '../../shared/rpc';
import type { CallOptions, WorkerClient } from '../worker-client/client';

/** A started worker: its client and a way to hear that it died. */
export interface WorkerHandle {
  client: WorkerClient;
  onCrash(listener: (error: unknown) => void): () => void;
}

export interface RpcClient {
  call<T = unknown>(method: string, params?: unknown, options?: CallOptions): Promise<T>;
  /** Worker events of the current worker and of every later one. */
  onEvent(listener: (event: WorkerEvent) => void): () => void;
  /** Called after a crashed worker was replaced by a new one. */
  onRestart(listener: (error: unknown) => void): () => void;
  /** Ends the worker for good: pending calls fail with INTERNAL, no restart follows. */
  terminate(): void;
}

export interface RpcClientOptions {
  spawn: () => WorkerHandle;
}

export function createRpcClient({ spawn }: RpcClientOptions): RpcClient {
  const eventListeners = new Set<(event: WorkerEvent) => void>();
  const restartListeners = new Set<(error: unknown) => void>();
  let detach: Array<() => void> = [];
  let current: WorkerClient;
  let terminated = false;

  function start(): void {
    const handle = spawn();
    current = handle.client;
    detach = [
      handle.client.onEvent((event) => {
        for (const listener of [...eventListeners]) listener(event);
      }),
      handle.onCrash((error) => {
        restart(handle.client, error);
      }),
    ];
  }

  function stop(): void {
    for (const off of detach) off();
    detach = [];
    current.terminate();
  }

  function restart(crashed: WorkerClient, error: unknown): void {
    if (terminated || crashed !== current) return;
    stop();
    start();
    for (const listener of [...restartListeners]) listener(error);
  }

  start();

  return {
    call<T>(method: string, params?: unknown, options?: CallOptions): Promise<T> {
      if (terminated) return Promise.reject(new RecallError('INTERNAL', 'Worker terminated'));
      return current.call<T>(method, params, options);
    },
    onEvent(listener) {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    onRestart(listener) {
      restartListeners.add(listener);
      return () => restartListeners.delete(listener);
    },
    terminate() {
      if (terminated) return;
      terminated = true;
      stop();
    },
  };
}

export type LatestResult<T> = { current: true; value: T } | { current: false };

/**
 * Latest wins: each run aborts the previous one (its call is cancelled in the worker) and only
 * the newest run reports `current: true`; an older response that arrives later is ignored.
 */
export function latestWins<T>(): (load: (signal: AbortSignal) => Promise<T>) => Promise<LatestResult<T>> {
  let controller: AbortController | undefined;
  return async (load) => {
    controller?.abort();
    const own = new AbortController();
    controller = own;
    try {
      const value = await load(own.signal);
      return controller === own ? { current: true, value } : { current: false };
    } catch (error) {
      if (controller !== own) return { current: false };
      throw error;
    }
  };
}
