// DB worker entry: owns all IndexedDB access (§7.4, NFR-MAINT-003).
import { toRecallError } from '../shared/errors';
import type { MainToWorker, WorkerToMain } from '../shared/rpc';
import { createDispatcher } from './rpc/dispatcher';
import { discoverMethods } from './rpc/registry';
import type { MethodModule, MethodTable, WorkerServices } from './rpc/types';
import { createStorageService } from './services/storage';
import type { DatabaseSchema } from './store/db';
import { createWriterLock } from './store/lock';
import { resolveActiveDatabase } from './store/pointer';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (message: WorkerToMain): void => {
  scope.postMessage(message);
};

/** The collection schema of IU-003 (src/worker/store/schema.ts exports `schema`), if present. */
function collectionSchema(): DatabaseSchema | undefined {
  const modules = import.meta.glob<{ schema: DatabaseSchema }>('./store/schema.ts', { eager: true });
  return Object.values(modules)[0]?.schema;
}

async function loadMethods(): Promise<MethodTable> {
  const methods = discoverMethods();
  if (import.meta.env.MODE === 'e2e') {
    const probe: MethodModule = await import('./rpc/e2e/probe');
    return { ...methods, ...probe.methods };
  }
  return methods;
}

const lock = createWriterLock();
const services: WorkerServices = {
  lock,
  storage: createStorageService(typeof navigator.storage === 'undefined' ? undefined : navigator.storage),
  activeDatabase: null,
};
lock.onChange((state) => {
  post({ event: 'lock', state });
});

async function start(): Promise<MethodTable> {
  const methods = await loadMethods();
  try {
    const state = await lock.acquire();
    const schema = collectionSchema();
    const active = await resolveActiveDatabase({
      now: Date.now(),
      writer: state === 'writer',
      ...(schema ? { schema } : {}),
    });
    services.activeDatabase = active.name;
    post({ event: 'ready', lock: lock.state, database: active.name });
  } catch (error) {
    post({ event: 'startup-failed', error: toRecallError(error).toPayload() });
  }
  return methods;
}

const queued: MainToWorker[] = [];
let handle = (message: MainToWorker): void => {
  queued.push(message);
};
scope.onmessage = (event: MessageEvent<MainToWorker>) => {
  handle(event.data);
};

void start().then((methods) => {
  const dispatcher = createDispatcher({ methods, services, post });
  handle = (message) => {
    dispatcher.handle(message);
  };
  for (const message of queued.splice(0)) dispatcher.handle(message);
});
