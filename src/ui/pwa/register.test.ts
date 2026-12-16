// register.ts: update detection and applyUpdate() without automatic reloads (FR-113, WF-06).
import { describe, expect, it, vi } from 'vitest';
import { registerServiceWorker, type ServiceWorkerContainerLike } from './register';

class FakeTarget {
  private listeners = new Map<string, Array<() => void>>();
  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  removeEventListener(type: string, listener: () => void): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((l) => l !== listener),
    );
  }
  dispatch(type: string): void {
    for (const l of this.listeners.get(type) ?? []) l();
  }
}

class FakeWorker extends FakeTarget {
  state = 'installing';
  postMessage = vi.fn();
  set(state: string): void {
    this.state = state;
    this.dispatch('statechange');
  }
}

class FakeRegistration extends FakeTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  active: FakeWorker | null = null;
  update = vi.fn(() => Promise.resolve());
  startInstall(worker: FakeWorker): void {
    this.installing = worker;
    this.dispatch('updatefound');
  }
}

function setup(controlled: boolean) {
  const registration = new FakeRegistration();
  const container = Object.assign(new FakeTarget(), {
    controller: controlled ? new FakeWorker() : null,
    register: vi.fn(() => Promise.resolve(registration)),
  });
  const reload = vi.fn();
  const pwa = registerServiceWorker({
    container: container as unknown as ServiceWorkerContainerLike,
    scriptUrl: '/learning/sw.js',
    scope: '/learning/',
    reload,
  });
  const events: string[] = [];
  pwa.on((e) => events.push(e.type));
  return { registration, container, reload, pwa, events };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('service worker registration', () => {
  it('registers sw.js with scope /learning/ and bypasses the HTTP cache for update checks', async () => {
    const { container } = setup(false);
    await tick();
    expect(container.register).toHaveBeenCalledWith('/learning/sw.js', { scope: '/learning/', updateViaCache: 'none' });
  });

  it('reports offline-ready on the first install, not update-available', async () => {
    const { registration, events } = setup(false);
    await tick();
    const worker = new FakeWorker();
    registration.startInstall(worker);
    worker.set('installed');
    expect(events).toEqual(['registered', 'offline-ready']);
  });

  it('reports update-available when a new worker installs while the page is controlled, and never reloads by itself', async () => {
    const { registration, container, reload, pwa, events } = setup(true);
    await tick();
    const worker = new FakeWorker();
    registration.startInstall(worker);
    registration.waiting = worker;
    worker.set('installed');
    expect(events).toContain('update-available');
    expect(pwa.updateAvailable).toBe(true);
    container.dispatch('controllerchange');
    expect(reload).not.toHaveBeenCalled();
  });

  it('reports a worker that is already waiting at startup', async () => {
    const registration = new FakeRegistration();
    registration.waiting = new FakeWorker();
    const container = Object.assign(new FakeTarget(), {
      controller: new FakeWorker(),
      register: vi.fn(() => Promise.resolve(registration)),
    });
    const pwa = registerServiceWorker({
      container: container as unknown as ServiceWorkerContainerLike,
      scriptUrl: 'sw.js',
      scope: '/',
      reload: vi.fn(),
    });
    await tick();
    expect(pwa.updateAvailable).toBe(true);
  });

  it('applyUpdate() tells the waiting worker to activate and reloads once it controls the page', async () => {
    const { registration, container, reload, pwa } = setup(true);
    await tick();
    const worker = new FakeWorker();
    registration.startInstall(worker);
    registration.waiting = worker;
    worker.set('installed');

    const applied = pwa.applyUpdate();
    await tick();
    expect(reload).not.toHaveBeenCalled();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    container.dispatch('controllerchange');
    await applied;
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('checkForUpdate() asks the registration to check sw.js', async () => {
    const { registration, pwa } = setup(true);
    await tick();
    await pwa.checkForUpdate();
    expect(registration.update).toHaveBeenCalled();
  });

  it('does nothing where service workers are unsupported', () => {
    const pwa = registerServiceWorker({ container: undefined, scriptUrl: 'sw.js', scope: '/', reload: vi.fn() });
    expect(pwa.updateAvailable).toBe(false);
  });
});
