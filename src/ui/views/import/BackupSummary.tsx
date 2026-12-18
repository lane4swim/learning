// Backup contents and restore confirmation (FR-133 step 3): date, app version, counts and media;
// restoring always asks first, because it replaces the collection.
import { useSignal } from '@preact/signals';
import { t } from '../../i18n';
import type { BackupInspect, ImportStore } from '../../state/importStore';
import { Dialog } from '../decks/Dialog';
import { formatDate, formatNumber, restoreWarning } from './format';

const COUNTS = ['notes', 'cards', 'revlog', 'media'] as const;

export function BackupSummary({ store, info }: { store: ImportStore; info: BackupInspect }) {
  const confirming = useSignal(false);
  return (
    <section class="import-summary" aria-labelledby="import-backup-title">
      <h3 id="import-backup-title">{t('import.backup.title')}</h3>
      <dl class="import-counts">
        <div>
          <dt>{t('import.backup.created')}</dt>
          <dd>{formatDate(info.manifest.createdAt)}</dd>
        </div>
        <div>
          <dt>{t('import.backup.app')}</dt>
          <dd>{info.manifest.app.version}</dd>
        </div>
        {COUNTS.map((key) => (
          <div key={key}>
            <dt>{t(`import.count.${key}`)}</dt>
            <dd>{formatNumber(info.counts[key])}</dd>
          </div>
        ))}
      </dl>
      <p>{info.manifest.includesMedia ? t('import.backup.withMedia') : t('import.backup.withoutMedia')}</p>
      {info.warnings.length > 0 && (
        <ul class="import-warnings">
          {info.warnings.map((warning, i) => (
            <li key={i}>{restoreWarning(warning)}</li>
          ))}
        </ul>
      )}
      <p class="import-hint">{t('import.backup.replaces')}</p>
      <div class="import-actions">
        <button
          type="button"
          class="button button--danger button--large"
          onClick={() => {
            confirming.value = true;
          }}
        >
          {t('import.backup.restore')}
        </button>
        <button
          type="button"
          class="button"
          onClick={() => {
            store.reset();
          }}
        >
          {t('import.another')}
        </button>
      </div>
      {confirming.value && (
        <Dialog
          title={t('import.confirm.title')}
          onClose={() => {
            confirming.value = false;
          }}
        >
          <p class="dialog__text">{t('import.confirm.text', { date: formatDate(info.manifest.createdAt) })}</p>
          <div class="dialog__actions">
            <button
              type="button"
              class="button"
              onClick={() => {
                confirming.value = false;
              }}
            >
              {t('import.cancel')}
            </button>
            <button
              type="button"
              class="button button--danger"
              onClick={() => {
                confirming.value = false;
                void store.start();
              }}
            >
              {t('import.confirm.replace')}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
