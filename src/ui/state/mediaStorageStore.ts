// Media storage state (FR-052, IOS-01): whether this browser can keep media (Blobs) in IndexedDB.
// Asked once per app start; a failed check is not a reason to warn. The warning outranks the
// install guidance, so a small phone never stacks both banners above the content.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import type { RpcClient } from './rpcClient';

export interface MediaStorageStore {
  /** True while the media storage warning should show. */
  readonly warning: ReadonlySignal<boolean>;
  /** Asks the worker once; later calls do nothing. */
  check(rpc: RpcClient): Promise<void>;
  dismiss(): void;
}

export function createMediaStorageStore(): MediaStorageStore {
  const unsupported = signal(false);
  const dismissed = signal(false);
  let checked = false;
  return {
    warning: computed(() => unsupported.value && !dismissed.value),
    async check(rpc) {
      if (checked) return;
      checked = true;
      try {
        const result = await rpc.call<{ blobs: boolean }>('media.storageCheck');
        unsupported.value = !result.blobs;
      } catch {
        // Not knowing is not a reason to warn.
      }
    },
    dismiss() {
      dismissed.value = true;
    },
  };
}

let shared: MediaStorageStore | undefined;
/** The app's media storage store (created on first use). */
export function mediaStorageStore(): MediaStorageStore {
  shared ??= createMediaStorageStore();
  return shared;
}
