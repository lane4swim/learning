// Startup gating, takeover screen and read-only banner (FR-002, FR-116, §9.5; plan IU-033).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLockStore } from '../state/lockStore';
import { createMediaStorageStore } from '../state/mediaStorageStore';
import { createRpcClient } from '../state/rpcClient';
import { FakeWorker, flush } from '../state/testing';
import { createToastStore } from '../state/toastStore';
import { createUpdateStore } from '../state/updateStore';
import { App } from './App';

function setup() {
  const worker = new FakeWorker();
  const rpc = createRpcClient({ spawn: () => worker.handle() });
  const toasts = createToastStore();
  const lock = createLockStore();
  lock.connect(rpc, { toasts });
  const updates = createUpdateStore();
  const mediaStorage = createMediaStorageStore();
  render(<App rpc={rpc} stores={{ lock, toasts, updates, mediaStorage }} />);
  return { worker, lock, toasts };
}

afterEach(cleanup);

async function becomeWriter(worker: FakeWorker): Promise<void> {
  await act(async () => {
    worker.emit({ event: 'ready', lock: 'writer', database: 'recall-1' });
    worker.resolve(worker.lastRequest('collection.open').id, { created: false });
    await flush();
  });
}

describe('App startup', () => {
  it('shows the startup screen with migration progress before the frame', async () => {
    const { worker } = setup();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Recall');
    await act(() => {
      worker.emit({ event: 'startup-progress', migration: { phase: 'migrate', done: 2, total: 4 } });
    });
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('2');
    expect(bar.getAttribute('aria-valuemax')).toBe('4');
  });

  it('renders the frame once the collection is open', async () => {
    const { worker } = setup();
    await becomeWriter(worker);
    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getAllByRole('navigation').length).toBeGreaterThan(0);
  });

  it('DB_VERSION_NEWER shows "Please reload to update"', async () => {
    const { worker } = setup();
    await act(() => {
      worker.emit({ event: 'startup-failed', error: { code: 'DB_VERSION_NEWER', message: 'x', details: {} } });
    });
    expect(screen.getByRole('alert').textContent).toContain('Please reload to update');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });

  it('a read-only start shows "Open in another tab — take over?" and takes over on click', async () => {
    const { worker } = setup();
    await act(() => {
      worker.emit({ event: 'ready', lock: 'read-only', database: 'recall-1' });
    });
    expect(screen.getByText('Open in another tab — take over?')).toBeTruthy();
    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Take over' }));
    });
    expect(worker.lastRequest('lock.takeOver')).toBeTruthy();
    worker.resolve(worker.lastRequest('lock.takeOver').id, { state: 'writer' });
    await becomeWriter(worker);
    expect(screen.getByRole('main')).toBeTruthy();
  });

  it('a writer that loses the lock shows the read-only banner with a take-over button', async () => {
    const { worker } = setup();
    await becomeWriter(worker);
    await act(() => {
      worker.emit({ event: 'lock', state: 'read-only' });
    });
    const banner = screen.getAllByRole('status').find((el) => el.textContent.includes('open in another tab'));
    expect(banner).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Take over' })).toBeTruthy();
  });

  it('renders toasts and dismisses them', async () => {
    const { toasts } = setup();
    await act(() => {
      toasts.push({ kind: 'info', messageKey: 'app.workerRestarted' });
    });
    expect(screen.getByText('The app restarted its database worker.')).toBeTruthy();
    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    });
    expect(screen.queryByText('The app restarted its database worker.')).toBeNull();
  });

  it('puts banners after the skip link and the navigation in the tab order', async () => {
    const { worker } = setup();
    await becomeWriter(worker);
    await act(async () => {
      worker.resolve(worker.lastRequest('media.storageCheck').id, { blobs: false });
      await flush();
    });
    const skip = screen.getByRole('link', { name: 'Skip to content' });
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    const dismiss = screen.getByRole('button', { name: 'Dismiss' });
    const follows = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(skip, nav)).toBe(true);
    expect(follows(nav, dismiss)).toBe(true);
  });

  it('shows the media storage warning instead of the install guidance, never both', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    );
    const { worker } = setup();
    await becomeWriter(worker);
    expect(screen.getByRole('heading', { name: 'Install the app' })).toBeTruthy();
    await act(async () => {
      worker.resolve(worker.lastRequest('media.storageCheck').id, { blobs: false });
      await flush();
    });
    expect(screen.getByRole('region', { name: 'Images and audio cannot be saved' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Install the app' })).toBeNull();
    vi.restoreAllMocks();
  });
});
