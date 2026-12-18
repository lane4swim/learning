import { render } from 'preact';
import { App } from './ui/app/App';
import { registerServiceWorker } from './ui/pwa/register';
import { lockStore } from './ui/state/lockStore';
import { createRpcClient, type WorkerHandle } from './ui/state/rpcClient';
import { toastStore } from './ui/state/toastStore';
import { updateStore } from './ui/state/updateStore';
import { createPersistence } from './ui/worker-client/persist';
import { createWorkerClient } from './ui/worker-client/client';

/** Starts the DB worker (a module worker, bundled by Vite); an `error` event counts as a crash. */
function spawnWorker(): WorkerHandle {
  const worker = new Worker(new URL('./worker/main.ts', import.meta.url), { type: 'module', name: 'recall-db' });
  return {
    client: createWorkerClient(worker),
    onCrash: (listener) => {
      const onError = (event: ErrorEvent): void => {
        listener(event.error ?? event.message);
      };
      worker.addEventListener('error', onError);
      return () => {
        worker.removeEventListener('error', onError);
      };
    },
  };
}

const worker = createRpcClient({ spawn: spawnWorker });
lockStore().connect(worker, { toasts: toastStore() });
void createPersistence(typeof navigator.storage === 'undefined' ? undefined : navigator.storage).ensure();

// Test hook for the durability E2E test (TC-114). Exists only in builds made with `--mode e2e`;
// Vite replaces MODE at build time, so production bundles contain neither the hook nor the probe methods.
if (import.meta.env.MODE === 'e2e') {
  Object.assign(window, {
    __recall: {
      call: (method: string, params?: unknown) => worker.call(method, params),
      terminate: () => {
        worker.terminate();
      },
    },
  });
}

// Test-only mount hook for the card view E2E tests (TC-090, TC-092, TC-095; plan IU-031), only in
// builds made with `--mode e2e`: production bundles contain neither the hook nor its module.
if (import.meta.env.MODE === 'e2e') {
  void import('./ui/cardview/e2e').then((hook) => {
    hook.installCardViewHook();
  });
}

// FR-112/FR-113: the service worker exists only in builds (src/sw/, built by vite.config.ts).
const pwa = import.meta.env.PROD
  ? registerServiceWorker({
      container: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
      scriptUrl: `${import.meta.env.BASE_URL}sw.js`,
      scope: import.meta.env.BASE_URL,
      reload: () => {
        location.reload();
      },
    })
  : undefined;
updateStore().connect(pwa);

// Test hook for the update E2E test (TC-117), only in builds made with `--mode e2e`.
if (import.meta.env.MODE === 'e2e' && pwa) {
  const events: string[] = [];
  pwa.on((event) => events.push(event.type));
  Object.assign(window, {
    __recallPwa: { events, checkForUpdate: () => pwa.checkForUpdate(), applyUpdate: () => pwa.applyUpdate() },
  });
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
render(<App rpc={worker} />, root);
