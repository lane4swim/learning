// Toast region (§9.5): a polite live region; errors are announced assertively.
import { t } from '../../i18n';
import { toastStore, type ToastStore } from '../../state/toastStore';
import './toast.css';

export function ToastRegion({ store = toastStore() }: { store?: ToastStore }) {
  return (
    <section class="toasts" aria-label={t('app.notifications')}>
      {store.toasts.value.map((toast) => (
        <div key={toast.id} class={`toast toast--${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
          <p class="toast__text">{t(toast.messageKey)}</p>
          {toast.action && (
            <button type="button" class="toast__button" onClick={() => void toast.action?.run()}>
              {t(toast.action.labelKey)}
            </button>
          )}
          <button
            type="button"
            class="toast__button"
            onClick={() => {
              store.dismiss(toast.id);
            }}
          >
            {t('app.dismiss')}
          </button>
        </div>
      ))}
    </section>
  );
}
