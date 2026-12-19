// The timebox message on the review screen (FR-122): "N cards in M minutes" each time the timebox
// elapses. An inline status line with a close button, because toasts carry no message values.
import { t } from '../../i18n';
import './timebox.css';

export function TimeboxNotice({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <div class="timebox">
      <p role="status" class="timebox__message">
        {message}
      </p>
      <button type="button" class="button" onClick={onClose}>
        {t('settings.close')}
      </button>
    </div>
  );
}
