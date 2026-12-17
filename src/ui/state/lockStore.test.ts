// Startup and writer-lock store (FR-002, FR-116, §9.5; plan IU-033). TC-072 is the E2E part.
import { describe, expect, it } from 'vitest';
import { RecallError } from '../../shared/errors';
import { createLockStore } from './lockStore';
import { createRpcClient } from './rpcClient';
import { FakeWorker, flush } from './testing';
import { createToastStore } from './toastStore';

function setup() {
  const workers: FakeWorker[] = [];
  const rpc = createRpcClient({
    spawn: () => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker.handle();
    },
  });
  const toasts = createToastStore();
  const store = createLockStore();
  store.connect(rpc, { toasts });
  const current = (): FakeWorker => {
    const worker = workers[workers.length - 1];
    if (!worker) throw new Error('no worker');
    return worker;
  };
  return { store, toasts, workers, current };
}

describe('lockStore startup', () => {
  it('starts in phase starting and shows migration progress', () => {
    const { store, current } = setup();
    expect(store.phase.value).toBe('starting');
    current().emit({ event: 'startup-progress', migration: { phase: 'migrate', done: 1, total: 4 } });
    expect(store.progress.value).toEqual({ phase: 'migrate', done: 1, total: 4 });
  });

  it('as writer: calls collection.open once after ready, then is ready', async () => {
    const { store, current } = setup();
    current().emit({ event: 'ready', lock: 'writer', database: 'recall-1' });
    expect(store.phase.value).toBe('starting');
    const open = current().lastRequest('collection.open');
    current().resolve(open.id, { created: true });
    await flush();
    expect(store.phase.value).toBe('ready');
    expect(store.lock.value).toBe('writer');
    expect(store.screen.value).toBe('app');
    expect(
      current()
        .requests()
        .filter((r) => r.method === 'collection.open'),
    ).toHaveLength(1);
  });

  it('fails with the error when collection.open fails', async () => {
    const { store, current } = setup();
    current().emit({ event: 'ready', lock: 'writer', database: 'recall-1' });
    current().reject(current().lastRequest('collection.open').id, new RecallError('STORAGE_QUOTA', 'full'));
    await flush();
    expect(store.phase.value).toBe('failed');
    expect(store.error.value?.code).toBe('STORAGE_QUOTA');
  });

  it('shows the startup error the worker reports', () => {
    const { store, current } = setup();
    current().emit({
      event: 'startup-failed',
      error: { code: 'DB_VERSION_NEWER', message: 'newer', details: {} },
    });
    expect(store.phase.value).toBe('failed');
    expect(store.error.value?.code).toBe('DB_VERSION_NEWER');
  });
});

describe('lockStore takeover (FR-116)', () => {
  it('a tab that starts read-only offers the takeover screen and opens no collection', () => {
    const { store, current } = setup();
    current().emit({ event: 'ready', lock: 'read-only', database: 'recall-1' });
    expect(store.phase.value).toBe('ready');
    expect(store.screen.value).toBe('takeover');
    expect(
      current()
        .requests()
        .filter((r) => r.method === 'collection.open'),
    ).toHaveLength(0);
  });

  it('takeOver waits for the second ready, opens the collection and shows the app', async () => {
    const { store, current } = setup();
    current().emit({ event: 'ready', lock: 'read-only', database: null });
    const done = store.takeOver();
    expect(store.phase.value).toBe('starting');
    current().resolve(current().lastRequest('lock.takeOver').id, { state: 'writer' });
    current().emit({ event: 'lock', state: 'writer' });
    current().emit({ event: 'ready', lock: 'writer', database: 'recall-1' });
    current().resolve(current().lastRequest('collection.open').id, { created: false });
    await done;
    await flush();
    expect(store.phase.value).toBe('ready');
    expect(store.screen.value).toBe('app');
    expect(store.readOnly.value).toBe(false);
  });

  it('a writer that loses the lock stays in the app with the read-only banner', async () => {
    const { store, current } = setup();
    current().emit({ event: 'ready', lock: 'writer', database: 'recall-1' });
    current().resolve(current().lastRequest('collection.open').id, { created: false });
    await flush();
    current().emit({ event: 'lock', state: 'read-only' });
    expect(store.screen.value).toBe('app');
    expect(store.readOnly.value).toBe(true);
  });

  it('a failed takeover returns to the previous screen and reports the error', async () => {
    const { store, toasts, current } = setup();
    current().emit({ event: 'ready', lock: 'read-only', database: null });
    const done = store.takeOver();
    current().reject(current().lastRequest('lock.takeOver').id, new RecallError('INTERNAL', 'no locks'));
    await done;
    expect(store.phase.value).toBe('ready');
    expect(store.screen.value).toBe('takeover');
    expect(toasts.toasts.value[0]?.messageKey).toBe('app.error.INTERNAL');
  });
});

describe('lockStore and worker restarts (TC-140)', () => {
  it('goes back to starting and shows a notice when the worker restarts', async () => {
    const { store, toasts, workers, current } = setup();
    current().emit({ event: 'ready', lock: 'writer', database: 'recall-1' });
    current().resolve(current().lastRequest('collection.open').id, { created: false });
    await flush();
    workers[0]?.crash();
    expect(store.phase.value).toBe('starting');
    expect(toasts.toasts.value.map((t) => t.messageKey)).toContain('app.workerRestarted');
    current().emit({ event: 'ready', lock: 'writer', database: 'recall-1' });
    current().resolve(current().lastRequest('collection.open').id, { created: false });
    await flush();
    expect(store.phase.value).toBe('ready');
  });
});
