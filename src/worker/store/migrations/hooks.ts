// Pre-upgrade hooks register themselves here (no central list). IU-014 registers the automatic
// backup from its service module, which its RPC method file imports; method files are loaded
// before startup opens the collection (src/worker/main.ts).
import type { PreUpgradeHook } from './runner';

const hooks: PreUpgradeHook[] = [];

export function registerPreUpgradeHook(hook: PreUpgradeHook): () => void {
  hooks.push(hook);
  return () => {
    const index = hooks.indexOf(hook);
    if (index >= 0) hooks.splice(index, 1);
  };
}

export function preUpgradeHooks(): readonly PreUpgradeHook[] {
  return [...hooks];
}
