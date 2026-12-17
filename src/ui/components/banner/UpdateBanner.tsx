// "Update available — reload" banner (FR-113, WF-06). The reload waits for registered blockers.
import { t } from '../../i18n';
import { updateStore, type UpdateStore } from '../../state/updateStore';
import './banner.css';

export function UpdateBanner({ store = updateStore() }: { store?: UpdateStore }) {
  if (!store.available.value) return null;
  return (
    <div class="banner" role="status">
      <p class="banner__text">{store.deferred.value ? t('app.updateDeferred') : t('app.updateAvailable')}</p>
      {!store.deferred.value && (
        <button
          type="button"
          class="banner__action"
          onClick={() => {
            store.reload();
          }}
        >
          {t('app.reload')}
        </button>
      )}
    </div>
  );
}
