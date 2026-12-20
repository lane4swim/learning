// Loads the app settings and the collection options once the collection is open (SCR-013). Created
// at startup, the settings store applies the theme and language mirrored in localStorage, so the
// first paint matches; the collection's `meta` record then wins.
import { useEffect } from 'preact/hooks';
import type { RpcClient } from '../../state/rpcClient';
import { settingsStore } from '../../state/settingsStore';

export function SettingsSync({ rpc, active }: { rpc: RpcClient; active: boolean }) {
  const store = settingsStore();
  useEffect(() => {
    if (!active) return;
    store.load(rpc).catch((error: unknown) => {
      // The screens fall back to the defaults; the settings screen reports its own load error.
      console.error('Loading the settings failed', error);
    });
  }, [store, rpc, active]);
  return null;
}
