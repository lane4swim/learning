import { render } from 'preact';
import { App } from './ui/app/App';
import { createPersistence } from './ui/worker-client/persist';
import { startWorker } from './ui/worker-client/client';

const worker = startWorker();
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

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
render(<App />, root);
