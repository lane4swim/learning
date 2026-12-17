/** Worker RPC envelope of spec §9.1. Timestamps are epoch ms numbers. */
import type { ErrorPayload } from './errors';

export interface RpcRequest {
  id: string;
  method: string;
  params?: unknown;
}

/** cancel(id) of §9.1: ends a running or queued call with CANCELLED. */
export interface RpcCancel {
  cancel: string;
}

export type MainToWorker = RpcRequest | RpcCancel;

export interface Progress {
  phase: string;
  done: number;
  total: number;
}

export interface RpcSuccess {
  id: string;
  ok: true;
  result: unknown;
}

export interface RpcFailure {
  id: string;
  ok: false;
  error: ErrorPayload;
}

export type RpcResponse = RpcSuccess | RpcFailure;

export interface RpcProgress {
  id: string;
  progress: Progress;
}

export type LockState = 'writer' | 'read-only';

/** Events the worker sends without a request. */
export type WorkerEvent =
  | { event: 'ready'; lock: LockState; database: string | null }
  | { event: 'lock'; state: LockState }
  /** Migration progress while the writer prepares the collection, before `ready`. */
  | { event: 'startup-progress'; migration: Progress }
  | { event: 'startup-failed'; error: ErrorPayload };

export type WorkerToMain = RpcResponse | RpcProgress | WorkerEvent;

export function isCancel(message: MainToWorker): message is RpcCancel {
  return 'cancel' in message;
}
