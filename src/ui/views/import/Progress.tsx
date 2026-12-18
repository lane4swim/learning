// Progress of a running import or restore (FR-018): a progress bar and a cancel button.
import type { Progress as ProgressValue } from '../../../shared/rpc';
import { t } from '../../i18n';

export function percent(progress: ProgressValue | null): number | undefined {
  if (!progress || progress.total <= 0) return undefined;
  return Math.min(100, Math.round((progress.done / progress.total) * 100));
}

export function Progress({ progress, onCancel }: { progress: ProgressValue | null; onCancel: () => void }) {
  const value = percent(progress);
  return (
    <div class="import-progress">
      <div
        class="import-progress__bar"
        role="progressbar"
        aria-label={t('import.progress')}
        aria-valuemin={0}
        aria-valuemax={100}
        {...(value === undefined ? {} : { 'aria-valuenow': value })}
      >
        <span class="import-progress__fill" style={{ width: `${String(value ?? 0)}%` }} />
      </div>
      <p class="import-hint">{value === undefined ? t('import.preparing') : t('import.percent', { value })}</p>
      <button type="button" class="button" onClick={onCancel}>
        {t('import.cancel')}
      </button>
    </div>
  );
}
