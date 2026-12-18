import { RecallError, toRecallError } from '../../shared/errors';
import { isCancel, type MainToWorker, type RpcRequest, type WorkerToMain } from '../../shared/rpc';
import type { MethodContext, MethodTable, WorkerServices } from './types';

export interface DispatcherOptions {
  methods: MethodTable;
  services: WorkerServices;
  post: (message: WorkerToMain) => void;
}

/**
 * Runs after a call succeeded and its response was posted, before the next command starts (so it
 * sees a consistent collection). Errors are swallowed: the call already succeeded. IU-014 counts
 * activity for the automatic backup here (FR-117). Hooks register themselves (no central list).
 */
export type AfterCallHook = (method: string, ctx: MethodContext) => Promise<void> | void;

const afterCallHooks: AfterCallHook[] = [];

export function registerAfterCallHook(hook: AfterCallHook): () => void {
  afterCallHooks.push(hook);
  return () => {
    const index = afterCallHooks.indexOf(hook);
    if (index >= 0) afterCallHooks.splice(index, 1);
  };
}

export interface Dispatcher {
  handle(message: MainToWorker): void;
}

/**
 * Runs commands one at a time in arrival order (one writer, §8.4.3), so a command never
 * interleaves with another one's transaction. cancel(id) bypasses the queue.
 */
export function createDispatcher({ methods, services, post }: DispatcherOptions): Dispatcher {
  const controllers = new Map<string, AbortController>();
  let tail: Promise<void> = Promise.resolve();

  async function run(request: RpcRequest, controller: AbortController): Promise<void> {
    const { id } = request;
    const ctx: MethodContext = {
      services,
      signal: controller.signal,
      progress(progress) {
        if (!controller.signal.aborted) post({ id, progress });
      },
      throwIfCancelled() {
        if (controller.signal.aborted) throw new RecallError('CANCELLED', 'Cancelled');
      },
    };
    let succeeded = false;
    try {
      ctx.throwIfCancelled();
      const method = Object.hasOwn(methods, request.method) ? methods[request.method] : undefined;
      if (!method) throw new RecallError('INTERNAL', `Unknown method ${request.method}`);
      const result = await method(request.params, ctx);
      post({ id, ok: true, result });
      succeeded = true;
    } catch (error) {
      const coded = controller.signal.aborted ? new RecallError('CANCELLED', 'Cancelled') : toRecallError(error);
      post({ id, ok: false, error: coded.toPayload() });
    } finally {
      controllers.delete(id);
    }
    if (!succeeded) return;
    const hookCtx: MethodContext = {
      services,
      signal: new AbortController().signal,
      progress: () => undefined,
      throwIfCancelled: () => undefined,
    };
    for (const hook of [...afterCallHooks]) {
      try {
        await hook(request.method, hookCtx);
      } catch {
        // The call already succeeded; a hook reports its own failures.
      }
    }
  }

  return {
    handle(message) {
      if (isCancel(message)) {
        controllers.get(message.cancel)?.abort();
        return;
      }
      const controller = new AbortController();
      controllers.set(message.id, controller);
      tail = tail.then(() => run(message, controller));
    },
  };
}
