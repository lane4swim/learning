// SCR-011 import report (FR-017): counts, skipped rows, missing media and warnings, with links to
// the imported cards. Text from the file (media names, headers) is rendered as text.
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';
import type { RestoreReport, TextImportReport } from '../../state/importStore';
import { formatNumber, restoreWarning, skippedRow, textWarning } from './format';

/** Skipped rows listed one by one; the rest are counted. */
const SKIPPED_SHOWN = 100;

function Counts({ entries }: { entries: Array<[string, number]> }) {
  return (
    <dl class="import-counts">
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt>{t(`import.count.${key}`)}</dt>
          <dd data-testid={`count-${key}`}>{formatNumber(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <>
      <h4>{title}</h4>
      <ul class="import-warnings">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </>
  );
}

export function TextReport({ report, onAgain }: { report: TextImportReport; onAgain: () => void }) {
  const { counts } = report;
  const more = report.skipped.length - SKIPPED_SHOWN;
  return (
    <section class="import-report" aria-labelledby="import-report-title">
      <h3 id="import-report-title">{t('import.report.textTitle')}</h3>
      <Counts
        entries={[
          ['rows', counts.rows],
          ['added', counts.added],
          ['updated', counts.updated],
          ['duplicates', counts.duplicates],
          ['skipped', counts.skipped],
          ['cards', counts.cards],
          ['decksCreated', counts.decksCreated],
        ]}
      />
      <List
        title={t('import.report.skipped')}
        items={[
          ...report.skipped.slice(0, SKIPPED_SHOWN).map(skippedRow),
          ...(more > 0 ? [t('import.report.more', { count: more })] : []),
        ]}
      />
      <List title={t('import.report.missingMedia')} items={report.missingMedia} />
      <List title={t('import.report.warnings')} items={report.warnings.map(textWarning)} />
      <div class="import-actions">
        <Link class="button button--primary" to={{ name: 'browse', query: { q: 'added:1' } }}>
          {t('import.report.showCards')}
        </Link>
        <Link class="button" to={{ name: 'decks' }}>
          {t('import.report.decks')}
        </Link>
        <button type="button" class="button" onClick={onAgain}>
          {t('import.report.again')}
        </button>
      </div>
    </section>
  );
}

export function BackupReport({ report, onAgain }: { report: RestoreReport; onAgain: () => void }) {
  const { counts } = report;
  return (
    <section class="import-report" aria-labelledby="import-report-title">
      <h3 id="import-report-title">{t('import.report.backupTitle')}</h3>
      <Counts
        entries={[
          ['notes', counts.notes],
          ['cards', counts.cards],
          ['revlog', counts.revlog],
          ['media', counts.media],
        ]}
      />
      <List title={t('import.report.warnings')} items={report.warnings.map(restoreWarning)} />
      <div class="import-actions">
        <Link class="button button--primary" to={{ name: 'decks' }}>
          {t('import.report.decks')}
        </Link>
        <button type="button" class="button" onClick={onAgain}>
          {t('import.report.again')}
        </button>
      </div>
    </section>
  );
}
