// DB worker entry: owns all IndexedDB access (§7.4, NFR-MAINT-003).
import { toRecallError } from '../shared/errors';
import type { MainToWorker, WorkerToMain } from '../shared/rpc';
import { createDispatcher } from './rpc/dispatcher';
import { discoverMethods } from './rpc/registry';
import type { MethodModule, MethodTable, WorkerServices } from './rpc/types';
import { createStorageService } from './services/storage';
import { createWriterLock } from './store/lock';
import { prepareCollection } from './store/migrations';
import { resolveActiveDatabase } from './store/pointer';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (message: WorkerToMain): void => {
  scope.postMessage(message);
};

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
    const writer = state === 'writer';
    const active = await resolveActiveDatabase({ now: Date.now(), writer });
    // Only the writer creates, upgrades and migrates the collection (§8.9, FR-114), before
    // `ready` is sent and before any request is served. Methods are loaded first, so their
    // modules can register pre-upgrade hooks.
    if (writer && active.name) (await prepareCollection(active.name)).close();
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
