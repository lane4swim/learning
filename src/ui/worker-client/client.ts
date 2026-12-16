// Low-level client for the DB worker: spawns it and correlates responses (spec §9.1).
// The signals-based client for UI code comes in IU-033 (src/ui/state/rpcClient.ts).
import { RecallError } from '../../shared/errors';
import type { MainToWorker, Progress, WorkerEvent, WorkerToMain } from '../../shared/rpc';

export interface WorkerLike {
  onmessage: ((event: MessageEvent<WorkerToMain>) => void) | null;
  postMessage(message: MainToWorker): void;
  terminate(): void;
}

export interface CallOptions {
  onProgress?: (progress: Progress) => void;
  /** Aborting sends cancel(id); the call then ends with CANCELLED. */
  signal?: AbortSignal;
}

export interface WorkerClient {
  call<T = unknown>(method: string, params?: unknown, options?: CallOptions): Promise<T>;
  onEvent(listener: (event: WorkerEvent) => void): () => void;
  terminate(): void;
}

interface Pending {
  resolve(result: unknown): void;
  reject(error: RecallError): void;
  onProgress: ((progress: Progress) => void) | undefined;
  cleanup(): void;
}

export function createWorkerClient(worker: WorkerLike): WorkerClient {
  const pending = new Map<string, Pending>();
  const listeners = new Set<(event: WorkerEvent) => void>();
  let counter = 0;

  worker.onmessage = ({ data }) => {
    if ('event' in data) {
      for (const listener of [...listeners]) listener(data);
      return;
    }
    const entry = pending.get(data.id);
    if (!entry) return;
    if ('progress' in data) {
      entry.onProgress?.(data.progress);
      return;
    }
    pending.delete(data.id);
    entry.cleanup();
    if (data.ok) entry.resolve(data.result);
    else entry.reject(new RecallError(data.error.code, data.error.message, data.error.details));
  };

  return {
    call<T>(method: string, params?: unknown, options: CallOptions = {}): Promise<T> {
      counter += 1;
      const id = String(counter);
      const { signal, onProgress } = options;
      return new Promise<T>((resolve, reject) => {
        const onAbort = (): void => {
          worker.postMessage({ cancel: id });
        };
        pending.set(id, {
          resolve: resolve,
          reject,
          onProgress,
          cleanup: () => signal?.removeEventListener('abort', onAbort),
        });
        worker.postMessage(params === undefined ? { id, method } : { id, method, params });
        if (signal?.aborted) onAbort();
        else signal?.addEventListener('abort', onAbort, { once: true });
      });
    },
    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    terminate() {
      worker.terminate();
      for (const [id, entry] of pending) {
        pending.delete(id);
        entry.cleanup();
        entry.reject(new RecallError('INTERNAL', 'Worker terminated'));
      }
    },
  };
}

/** Starts the DB worker (a module worker, bundled by Vite). */
export function startWorker(): WorkerClient {
  const worker = new Worker(new URL('../../worker/main.ts', import.meta.url), { type: 'module', name: 'recall-db' });
  return createWorkerClient(worker);
}
