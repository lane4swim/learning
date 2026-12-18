// SCR-012 export (FR-023, FR-130, FR-132): a backup file with or without media, or the notes as
// TSV text with the HTML and column options; progress with cancel; the file goes to the delivery
// module (save picker, share sheet or download link).
import { useMemo } from 'preact/hooks';
import { useRpc } from '../../app/RpcContext';
import { deliver as browserDeliver } from '../../files/deliver';
import { t } from '../../i18n';
import { toastStore } from '../../state/toastStore';
import { createExportStore, type Deliver, type ExportPhase, type ExportStore } from './exportStore';
import '../decks/decks.css';
import './export.css';

const TEXT_OPTIONS = ['html', 'notetype', 'deck', 'guid'] as const;

function Choice({ store }: { store: ExportStore }) {
  const options = store.options.value;
  const disabled = store.running.value;
  return (
    <fieldset class="export__group" disabled={disabled}>
      <legend>{t('export.what')}</legend>
      {(['backup', 'text'] as const).map((kind) => (
        <label key={kind} class="export__choice">
          <input
            type="radio"
            name="export-kind"
            value={kind}
            checked={options.kind === kind}
            onChange={() => {
              store.setKind(kind);
            }}
          />
          <span class="export__choice-title">{t(`export.kind.${kind}`)}</span>
          <span class="export__hint">{t(`export.kind.${kind}.hint`)}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Options({ store }: { store: ExportStore }) {
  const options = store.options.value;
  const disabled = store.running.value;
  if (options.kind === 'backup') {
    return (
      <fieldset class="export__group" disabled={disabled}>
        <legend>{t('export.options')}</legend>
        <label class="export__check">
          <input
            type="checkbox"
            checked={options.includeMedia}
            onChange={(event) => {
              store.setIncludeMedia(event.currentTarget.checked);
            }}
          />
          <span>{t('export.includeMedia')}</span>
        </label>
        <p class="export__hint">{t('export.includeMedia.hint')}</p>
      </fieldset>
    );
  }
  return (
    <fieldset class="export__group" disabled={disabled}>
      <legend>{t('export.options')}</legend>
      {TEXT_OPTIONS.map((key) => (
        <label key={key} class="export__check">
          <input
            type="checkbox"
            checked={options.text[key]}
            onChange={(event) => {
              store.setTextOption(key, event.currentTarget.checked);
            }}
          />
          <span>{t(`export.text.${key}`)}</span>
        </label>
      ))}
      <p class="export__hint">{t('export.text.hint')}</p>
    </fieldset>
  );
}

function percent(phase: ExportPhase): number | undefined {
  if (phase.name !== 'running' || !phase.progress || phase.progress.total <= 0) return undefined;
  return Math.min(100, Math.round((phase.progress.done / phase.progress.total) * 100));
}

function Status({ store }: { store: ExportStore }) {
  const phase = store.phase.value;
  if (phase.name === 'running') {
    const value = percent(phase);
    return (
      <div class="export__progress">
        <div
          class="export__bar"
          role="progressbar"
          aria-label={t('export.progress')}
          aria-valuemin={0}
          aria-valuemax={100}
          {...(value === undefined ? {} : { 'aria-valuenow': value })}
        >
          <span class="export__bar-fill" style={{ width: `${String(value ?? 0)}%` }} />
        </div>
        <p class="export__hint">{value === undefined ? t('export.preparing') : t('export.percent', { value })}</p>
        <button
          type="button"
          class="button"
          onClick={() => {
            store.cancel();
          }}
        >
          {t('export.cancel')}
        </button>
      </div>
    );
  }
  if (phase.name === 'cancelled') {
    return (
      <p role="status" class="export__status">
        {t('export.cancelled')}
      </p>
    );
  }
  if (phase.name !== 'done') return null;
  const saved = phase.outcome !== 'cancelled' && phase.outcome !== 'needsTap';
  return (
    <div class="export__done">
      <p role="status" class="export__status">
        {saved
          ? t(`export.done.${phase.outcome}`, { file: phase.file.fileName })
          : t(phase.outcome === 'needsTap' ? 'export.needsTap' : 'export.notSaved', { file: phase.file.fileName })}
      </p>
      {!saved && (
        <button type="button" class="button button--primary" onClick={() => void store.save()}>
          {t('export.save')}
        </button>
      )}
    </div>
  );
}

export function ExportScreen({ deliver = browserDeliver }: { deliver?: Deliver }) {
  const rpc = useRpc();
  const store = useMemo(
    () =>
      createExportStore(rpc, deliver, (error) => {
        toastStore().reportError(error);
      }),
    [rpc, deliver],
  );
  return (
    <section class="view export" aria-labelledby="view-title">
      <div class="view__header">
        <h2 id="view-title">{t('views.export')}</h2>
      </div>
      <form
        class="export__form"
        onSubmit={(event) => {
          event.preventDefault();
          void store.start();
        }}
      >
        <Choice store={store} />
        <Options store={store} />
        <div class="export__actions">
          <button type="submit" class="button button--primary button--large" disabled={store.running.value}>
            {t('export.start')}
          </button>
        </div>
      </form>
      <Status store={store} />
    </section>
  );
}
