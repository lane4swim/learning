// Test helpers for the import view (not imported by app code): an RPC double whose answers the
// test controls, with the call options (progress, AbortSignal) recorded.
import { RecallError } from '../../../shared/errors';
import type { RpcClient } from '../../state/rpcClient';
import type { CallOptions } from '../../worker-client/client';

export interface HeldCall {
  method: string;
  params: unknown;
  options: CallOptions | undefined;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

export type Answer = (params: unknown) => unknown;

/** Methods in `answers` reply at once; every other call waits for the test (calls[i].resolve). */
export function controlledRpc(answers: Record<string, Answer> = {}) {
  const calls: HeldCall[] = [];
  const rpc: RpcClient = {
    call<T>(method: string, params?: unknown, options?: CallOptions): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const call: HeldCall = { method, params, options, resolve: resolve as (value: unknown) => void, reject };
        calls.push(call);
        options?.signal?.addEventListener('abort', () => {
          reject(new RecallError('CANCELLED', 'Cancelled'));
        });
        const answer = answers[method];
        if (answer) {
          Promise.resolve()
            .then(() => answer(params))
            .then(call.resolve, call.reject);
        }
      });
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  const held = (method: string): HeldCall => {
    const found = calls.filter((call) => call.method === method).at(-1);
    if (!found) throw new Error(`no call of ${method}`);
    return found;
  };
  return { rpc, calls, held };
}
