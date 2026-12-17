// Read-only banner (FR-116): another tab took over the writer lock; this tab can take it back.
import { t } from '../../i18n';
import type { LockStore } from '../../state/lockStore';
import './banner.css';

export function ReadOnlyBanner({ store }: { store: LockStore }) {
  if (!store.readOnly.value) return null;
  return (
    <div class="banner banner--warning" role="status">
      <p class="banner__text">{t('app.readOnly')}</p>
      <button type="button" class="banner__action" onClick={() => void store.takeOver()}>
        {t('app.takeOver')}
      </button>
    </div>
  );
}
