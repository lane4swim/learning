// Service-worker registration and update flow (FR-112, FR-113, WF-06). It only reports events and
// offers applyUpdate(); it never reloads the page by itself. The banner UI is IU-033.

export type PwaEvent =
  | { type: 'registered' }
  /** First install finished: the app now works offline. */
  | { type: 'offline-ready' }
  /** A new version is installed and waiting; call applyUpdate() to switch to it. */
  | { type: 'update-available' }
  | { type: 'error'; error: unknown };

export interface PwaController {
  readonly updateAvailable: boolean;
  on(listener: (event: PwaEvent) => void): () => void;
  /** Checks sw.js for a new version now (it is also checked on every start). */
  checkForUpdate(): Promise<void>;
  /** Activates the waiting version and reloads once it controls the page. */
  applyUpdate(): Promise<void>;
}

type WorkerLike = Pick<ServiceWorker, 'state' | 'postMessage' | 'addEventListener'>;
type RegistrationLike = Pick<ServiceWorkerRegistration, 'addEventListener' | 'update'> & {
  installing: WorkerLike | null;
  waiting: WorkerLike | null;
};
export type ServiceWorkerContainerLike = Pick<
  ServiceWorkerContainer,
  'addEventListener' | 'removeEventListener' | 'controller'
> & {
  register(url: string, options: RegistrationOptions): Promise<RegistrationLike>;
};

export interface RegisterOptions {
  container: ServiceWorkerContainerLike | undefined;
  scriptUrl: string;
  scope: string;
  reload: () => void;
}

export function registerServiceWorker({ container, scriptUrl, scope, reload }: RegisterOptions): PwaController {
  const listeners = new Set<(event: PwaEvent) => void>();
  let registration: RegistrationLike | undefined;
  let waiting: WorkerLike | null = null;

  const emit = (event: PwaEvent): void => {
    for (const listener of [...listeners]) listener(event);
  };

  function markWaiting(worker: WorkerLike | null): void {
    if (!worker || worker === waiting) return;
    waiting = worker;
    emit({ type: 'update-available' });
  }

  function track(worker: WorkerLike): void {
    // A page that is already controlled gets an update; an uncontrolled one just finished its first install.
    const isUpdate = container?.controller != null;
    worker.addEventListener('statechange', () => {
      if (worker.state !== 'installed') return;
      if (isUpdate) markWaiting(registration?.waiting ?? worker);
      else emit({ type: 'offline-ready' });
    });
  }

  const ready = (async () => {
    if (!container) return;
    try {
      registration = await container.register(scriptUrl, { scope, updateViaCache: 'none' });
      emit({ type: 'registered' });
      if (registration.waiting && container.controller) markWaiting(registration.waiting);
      registration.addEventListener('updatefound', () => {
        if (registration?.installing) track(registration.installing);
      });
    } catch (error) {
      emit({ type: 'error', error });
    }
  })();

  return {
    get updateAvailable() {
      return waiting !== null;
    },
    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async checkForUpdate() {
      await ready;
      await registration?.update();
    },
    async applyUpdate() {
      await ready;
      const worker = waiting;
      if (!worker || !container) return;
      await new Promise<void>((resolve) => {
        const onChange = (): void => {
          container.removeEventListener('controllerchange', onChange);
          resolve();
        };
        container.addEventListener('controllerchange', onChange);
        worker.postMessage({ type: 'SKIP_WAITING' });
      });
      reload();
    },
  };
}
