// Test helpers for the deck views (not imported by app code): a scripted RPC client.
import { render } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { RpcProvider } from '../../app/RpcContext';
import type { RpcClient } from '../../state/rpcClient';

export type Handler = (params: unknown) => unknown;

export interface ScriptedRpc extends RpcClient {
  calls: Array<{ method: string; params: unknown }>;
  handle(method: string, handler: Handler): void;
}

export function scriptedRpc(handlers: Record<string, Handler> = {}): ScriptedRpc {
  const table = new Map(Object.entries(handlers));
  const calls: ScriptedRpc['calls'] = [];
  return {
    calls,
    handle(method, handler) {
      table.set(method, handler);
    },
    call<T>(method: string, params?: unknown): Promise<T> {
      calls.push({ method, params });
      const handler = table.get(method);
      if (!handler) return Promise.reject(new Error(`unexpected call ${method}`));
      return Promise.resolve().then(() => handler(params) as T);
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
}

export function renderWith(rpc: RpcClient, ui: ComponentChildren) {
  return render(<RpcProvider rpc={rpc}>{ui}</RpcProvider>);
}

/** Resolves when called; lets a test hold a response back. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
