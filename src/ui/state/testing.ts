// Test doubles for the UI state tests (not imported by app code).
import { RecallError } from '../../shared/errors';
import type { MainToWorker, RpcRequest, WorkerEvent, WorkerToMain } from '../../shared/rpc';
import { createWorkerClient, type WorkerLike } from '../worker-client/client';
import type { WorkerHandle } from './rpcClient';

/** A worker that records requests and answers only when the test says so. */
export class FakeWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<WorkerToMain>) => void) | null = null;
  readonly sent: MainToWorker[] = [];
  terminated = false;
  private crashListeners = new Set<(error: unknown) => void>();

  postMessage(message: MainToWorker): void {
    this.sent.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  requests(): RpcRequest[] {
    return this.sent.filter((m): m is RpcRequest => 'method' in m);
  }
  lastRequest(method?: string): RpcRequest {
    const found = this.requests().filter((r) => method === undefined || r.method === method);
    const last = found[found.length - 1];
    if (!last) throw new Error(`no request${method ? ` for ${method}` : ''}`);
    return last;
  }
  deliver(data: WorkerToMain): void {
    this.onmessage?.({ data } as MessageEvent<WorkerToMain>);
  }
  resolve(id: string, result: unknown): void {
    this.deliver({ id, ok: true, result });
  }
  reject(id: string, error: RecallError): void {
    this.deliver({ id, ok: false, error: error.toPayload() });
  }
  emit(event: WorkerEvent): void {
    this.deliver(event);
  }
  crash(error: unknown = new Error('boom')): void {
    for (const listener of [...this.crashListeners]) listener(error);
  }
  handle(): WorkerHandle {
    return {
      client: createWorkerClient(this),
      onCrash: (listener) => {
        this.crashListeners.add(listener);
        return () => this.crashListeners.delete(listener);
      },
    };
  }
}

/** Lets pending promise callbacks run. */
export function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
