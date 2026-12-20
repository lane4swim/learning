// App root (IU-005, IU-033): global styles, startup gating, takeover, banners and toasts.
// "Recall" is the working title (OQ-002). Without an RPC client (component tests of the frame)
// the lock store stays disconnected and the frame renders directly.
import '../styles/tokens.css';
import '../styles/base.css';
import { BackupReminderBanner } from '../components/banner/BackupReminderBanner';
import { MediaStorageBanner } from '../components/banner/MediaStorageBanner';
import { ReadOnlyBanner } from '../components/banner/ReadOnlyBanner';
import { UpdateBanner } from '../components/banner/UpdateBanner';
import { InstallBanner } from '../components/installBanner/InstallBanner';
import { ShortcutReference } from '../components/shortcuts/ShortcutReference';
import { ToastRegion } from '../components/toast/ToastRegion';
import { lockStore, type LockStore } from '../state/lockStore';
import { mediaStorageStore, type MediaStorageStore } from '../state/mediaStorageStore';
import { routeStore } from '../state/routeStore';
import type { RpcClient } from '../state/rpcClient';
import { toastStore, type ToastStore } from '../state/toastStore';
import { updateStore, type UpdateStore } from '../state/updateStore';
import { SettingsSync } from '../views/settings/SettingsSync';
import { StartupError, StartupScreen, TakeoverScreen } from '../views/takeover/StartupScreens';
import { Frame } from './Frame';
import type { ComponentChildren } from 'preact';
import { RpcProvider } from './RpcContext';

export interface AppStores {
  lock: LockStore;
  toasts: ToastStore;
  updates: UpdateStore;
  mediaStorage?: MediaStorageStore;
}

export interface AppProps {
  rpc?: RpcClient;
  stores?: AppStores;
  reload?: () => void;
}

function Content({ lock, reload, banners }: { lock: LockStore; reload: () => void; banners: ComponentChildren }) {
  switch (lock.screen.value) {
    case 'startup':
      return (
        <>
          {banners}
          <StartupScreen store={lock} />
        </>
      );
    case 'failed':
      return (
        <>
          {banners}
          <StartupError store={lock} reload={reload} />
        </>
      );
    case 'takeover':
      return (
        <>
          {banners}
          <TakeoverScreen store={lock} />
        </>
      );
    case 'frame':
    case 'app':
      // In the frame the banners follow the skip link and the navigation in the tab order.
      return <Frame banners={banners} />;
  }
}

/**
 * §10.9: the install guidance banner (FR-128) belongs to the deck list. The media storage warning
 * outranks it, so a small phone never shows both above the content.
 */
function InstallGuidance({ lock, media }: { lock: LockStore; media: MediaStorageStore }) {
  const screen = lock.screen.value;
  if (screen !== 'frame' && screen !== 'app') return null;
  if (media.warning.value) return null;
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
  const media = stores.mediaStorage ?? mediaStorageStore();
  const banners = (
    <div class="banners">
      <UpdateBanner store={stores.updates} />
      <ReadOnlyBanner store={stores.lock} />
      <InstallGuidance lock={stores.lock} media={media} />
      {rpc && <MediaStorageBanner rpc={rpc} store={media} active={stores.lock.screen.value === 'app'} />}
      {rpc && (
        <BackupReminderBanner rpc={rpc} active={stores.lock.screen.value === 'app' && !stores.lock.readOnly.value} />
      )}
    </div>
  );
  const body = (
    <>
      <Content lock={stores.lock} reload={reload} banners={banners} />
      <ToastRegion store={stores.toasts} />
      <ShortcutReference />
      {rpc && <SettingsSync rpc={rpc} active={stores.lock.screen.value === 'app'} />}
    </>
  );
  return rpc ? <RpcProvider rpc={rpc}>{body}</RpcProvider> : body;
}
