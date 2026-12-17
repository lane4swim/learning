// App updates (FR-113, WF-06): the banner offers a reload; the reload waits while a blocker
// (a running review, IU-022) is registered and happens once the last blocker is released.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import type { PwaController } from '../pwa/register';

export interface UpdateStore {
  /** A new version is installed and waiting. */
  readonly available: ReadonlySignal<boolean>;
  /** The user asked to reload, but a blocker holds it back. */
  readonly deferred: ReadonlySignal<boolean>;
  connect(pwa: PwaController | undefined): () => void;
  /** Applies the update now, or as soon as no blocker is left. */
  reload(): void;
  /** Holds back the reload until the returned release function is called. */
  registerBlocker(): () => void;
}

export function createUpdateStore(): UpdateStore {
  const available = signal(false);
  const deferred = signal(false);
  let controller: PwaController | undefined;
  let blockers = 0;

  function apply(): void {
    deferred.value = false;
    void controller?.applyUpdate();
  }

  return {
    available: computed(() => available.value),
    deferred: computed(() => deferred.value),
    connect(pwa) {
      controller = pwa;
      if (!pwa) return () => undefined;
      if (pwa.updateAvailable) available.value = true;
      return pwa.on((event) => {
        if (event.type === 'update-available') available.value = true;
      });
    },
    reload() {
      if (!available.value) return;
      if (blockers > 0) deferred.value = true;
      else apply();
    },
    registerBlocker() {
      blockers += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        blockers -= 1;
        if (blockers === 0 && deferred.value) apply();
      };
    },
  };
}

let shared: UpdateStore | undefined;
/** The app's update store (created on first use). */
export function updateStore(): UpdateStore {
  shared ??= createUpdateStore();
  return shared;
}

/** For the review session (IU-022): holds back an update reload until released. */
export function registerUpdateBlocker(): () => void {
  return updateStore().registerBlocker();
}
