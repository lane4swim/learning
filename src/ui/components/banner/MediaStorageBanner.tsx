// Media storage warning (FR-052, IOS-01): Safari in Private Browsing cannot keep Blobs in
// IndexedDB, so images and audio cannot be added. Once the collection is open, the worker is
// asked once; if it cannot store Blobs, this dismissible banner says so.
import { useEffect } from 'preact/hooks';
import { t } from '../../i18n';
import type { MediaStorageStore } from '../../state/mediaStorageStore';
import type { RpcClient } from '../../state/rpcClient';
import './banner.css';

export interface MediaStorageBannerProps {
  rpc: RpcClient;
  store: MediaStorageStore;
  /** True once the collection is open (the app screen shows). */
  active: boolean;
}

export function MediaStorageBanner({ rpc, store, active }: MediaStorageBannerProps) {
  useEffect(() => {
    if (active) void store.check(rpc);
  }, [active, rpc, store]);

  if (!store.warning.value) return null;
  return (
    <section class="banner banner--warning" aria-labelledby="media-storage-title">
      <div>
        {/* Not a heading: views own the page's level-2 heading. */}
        <p id="media-storage-title" class="banner__text banner__title">
          {t('app.mediaStorageTitle')}
        </p>
        <p class="banner__text">{t('app.mediaStorageText')}</p>
      </div>
      <button
        type="button"
        class="banner__action"
        onClick={() => {
          store.dismiss();
        }}
      >
        {t('app.dismiss')}
      </button>
    </section>
  );
}
