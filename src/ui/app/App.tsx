// App root (IU-005, IU-033): global styles, startup gating, takeover, banners and toasts.
// "Recall" is the working title (OQ-002). Without an RPC client (component tests of the frame)
// the lock store stays disconnected and the frame renders directly.
import '../styles/tokens.css';
import '../styles/base.css';
import { ReadOnlyBanner } from '../components/banner/ReadOnlyBanner';
import { UpdateBanner } from '../components/banner/UpdateBanner';
import { InstallBanner } from '../components/installBanner/InstallBanner';
import { ToastRegion } from '../components/toast/ToastRegion';
import { lockStore, type LockStore } from '../state/lockStore';
import { routeStore } from '../state/routeStore';
import type { RpcClient } from '../state/rpcClient';
import { toastStore, type ToastStore } from '../state/toastStore';
import { updateStore, type UpdateStore } from '../state/updateStore';
import { StartupError, StartupScreen, TakeoverScreen } from '../views/takeover/StartupScreens';
import { Frame } from './Frame';
import { RpcProvider } from './RpcContext';

export interface AppStores {
  lock: LockStore;
  toasts: ToastStore;
  updates: UpdateStore;
}

export interface AppProps {
  rpc?: RpcClient;
  stores?: AppStores;
  reload?: () => void;
}

function Content({ lock, reload }: { lock: LockStore; reload: () => void }) {
  switch (lock.screen.value) {
    case 'startup':
      return <StartupScreen store={lock} />;
    case 'failed':
      return <StartupError store={lock} reload={reload} />;
    case 'takeover':
      return <TakeoverScreen store={lock} />;
    case 'frame':
    case 'app':
      return <Frame />;
  }
}

/** §10.9: the install guidance banner (FR-128) belongs to the deck list. */
function InstallGuidance({ lock }: { lock: LockStore }) {
  const screen = lock.screen.value;
  if (screen !== 'frame' && screen !== 'app') return null;
  if (routeStore().route.value.name !== 'decks') return null;
  return <InstallBanner />;
}

export function App({
  rpc,
  stores = { lock: lockStore(), toasts: toastStore(), updates: updateStore() },
  reload = () => {
    location.reload();
  },
}: AppProps = {}) {
  const body = (
    <>
      <div class="banners">
        <UpdateBanner store={stores.updates} />
        <ReadOnlyBanner store={stores.lock} />
        <InstallGuidance lock={stores.lock} />
      </div>
      <Content lock={stores.lock} reload={reload} />
      <ToastRegion store={stores.toasts} />
    </>
  );
  return rpc ? <RpcProvider rpc={rpc}>{body}</RpcProvider> : body;
}
