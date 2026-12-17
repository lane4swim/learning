// DB worker entry: owns all IndexedDB access (§7.4, NFR-MAINT-003).
import { toRecallError } from '../shared/errors';
import type { MainToWorker, Progress, WorkerToMain } from '../shared/rpc';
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
let started = false;
lock.onChange((state) => {
  post({ event: 'lock', state });
  // A takeover after startup (FR-116): this tab now prepares the collection as writer and
  // reports `ready` again, as a tab that started as writer does.
  if (started && state === 'writer') void open(true);
});

/** Resolves the active database and, as writer, prepares it; then reports `ready`. */
async function open(writer: boolean): Promise<void> {
  try {
    const active = await resolveActiveDatabase({ now: Date.now(), writer });
    // Only the writer creates, upgrades and migrates the collection (§8.9, FR-114), before
    // `ready` is sent. Migration progress goes to the page as startup-progress.
    if (writer && active.name) {
      const onProgress = (progress: Progress): void => {
        post({ event: 'startup-progress', migration: progress });
      };
      (await prepareCollection(active.name, { onProgress })).close();
    }
    services.activeDatabase = active.name;
    post({ event: 'ready', lock: lock.state, database: active.name });
  } catch (error) {
    post({ event: 'startup-failed', error: toRecallError(error).toPayload() });
  }
}

async function start(): Promise<MethodTable> {
  // Methods are loaded first, so their modules can register pre-upgrade hooks before any
  // request is served.
  const methods = await loadMethods();
  try {
    const state = await lock.acquire();
    await open(state === 'writer');
  } catch (error) {
    post({ event: 'startup-failed', error: toRecallError(error).toPayload() });
  }
  started = true;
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
