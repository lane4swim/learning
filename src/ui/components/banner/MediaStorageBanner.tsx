// Media storage warning (FR-052, IOS-01): Safari in Private Browsing cannot keep Blobs in
// IndexedDB, so images and audio cannot be added. Once the collection is open, the worker is
// asked once; if it cannot store Blobs, this dismissible banner says so.
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { t } from '../../i18n';
import type { RpcClient } from '../../state/rpcClient';
import './banner.css';

export interface MediaStorageBannerProps {
  rpc: RpcClient;
  /** True once the collection is open (the app screen shows). */
  active: boolean;
}

export function MediaStorageBanner({ rpc, active }: MediaStorageBannerProps) {
  const unsupported = useSignal(false);
  const checked = useSignal(false);
  const dismissed = useSignal(false);

  useEffect(() => {
    if (!active || checked.value) return;
    checked.value = true;
    rpc.call<{ blobs: boolean }>('media.storageCheck').then(
      (result) => {
        unsupported.value = !result.blobs;
      },
      () => undefined, // A failed check is not a reason to warn.
    );
  }, [active, rpc, checked, unsupported]);

  if (!unsupported.value || dismissed.value) return null;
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
          dismissed.value = true;
        }}
      >
        {t('app.dismiss')}
      </button>
    </section>
  );
}
