// Optimise control in the FSRS section of the deck options (FR-087, API-022): runs fsrs.optimize
// for the preset with progress and cancel, shows the old and new log loss and saves the
// parameters only when the user chooses to use them.
import { useContext, useMemo } from 'preact/hooks';
import { toRecallError } from '../../../../shared/errors';
import { i18n, t } from '../../../i18n';
import { RpcContext } from '../../../app/RpcContext';
import { toastStore } from '../../../state/toastStore';
import { Dialog } from '../../decks/Dialog';
import type { OptionsStore } from '../optionsStore';
import { createOptimizeStore, type OptimizeStore } from './optimizeStore';
import './optimize.css';

const report = (error: unknown): void => {
  toastStore().reportError(toRecallError(error));
};

const loss = (value: number): string =>
  new Intl.NumberFormat(i18n().locale.value, { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(value);

export function Optimize({ store }: { store: OptionsStore }) {
  const rpc = useContext(RpcContext);
  const optimize = useMemo(() => (rpc ? createOptimizeStore(rpc, store) : null), [rpc, store]);
  const details = store.details.value;
  if (!details || !optimize) return null;
  const phase = optimize.phase.value;
  const dirty = store.dirty.value;
  return (
    <div class="optimize">
      <div class="optimize__row">
        <button
          type="button"
          class="button"
          aria-describedby="optimize-hint"
          disabled={dirty || store.busy.value || phase.name === 'running'}
          onClick={() => {
            optimize.run(details.preset.id).catch(report);
          }}
        >
          {t('optimize.button')}
        </button>
      </div>
      <p id="optimize-hint" class="field__hint">
        {dirty ? t('optimize.dirty') : t('optimize.hint')}
      </p>
      {phase.name === 'tooFew' && (
        <p class="field__hint" role="status">
          {t('optimize.tooFew', { min: phase.min, reviews: phase.reviews })}
        </p>
      )}
      <RunningDialog optimize={optimize} />
      <ResultDialog optimize={optimize} />
    </div>
  );
}

function RunningDialog({ optimize }: { optimize: OptimizeStore }) {
  const phase = optimize.phase.value;
  if (phase.name !== 'running') return null;
  const progress = phase.progress;
  const value =
    progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : undefined;
  return (
    <Dialog
      title={t('optimize.running')}
      onClose={() => {
        optimize.cancel();
      }}
    >
      <div
        class="options__progress"
        role="progressbar"
        aria-label={t('optimize.running')}
        aria-valuemin={0}
        aria-valuemax={100}
        {...(value === undefined ? {} : { 'aria-valuenow': value })}
      >
        <span class="options__progress-fill" style={{ width: `${String(value ?? 0)}%` }} />
      </div>
      <p class="dialog__text">{value === undefined ? t('optimize.preparing') : t('optimize.percent', { value })}</p>
      <div class="dialog__actions">
        <button
          type="button"
          class="button"
          onClick={() => {
            optimize.cancel();
          }}
        >
          {t('optimize.cancel')}
        </button>
      </div>
    </Dialog>
  );
}

function ResultDialog({ optimize }: { optimize: OptimizeStore }) {
  const phase = optimize.phase.value;
  if (phase.name !== 'result') return null;
  const { result } = phase;
  return (
    <Dialog
      title={t('optimize.resultTitle')}
      onClose={() => {
        optimize.dismiss();
      }}
    >
      <p class="dialog__text">{t('optimize.reviews', { reviews: result.reviews })}</p>
      <dl class="optimize__losses">
        <dt>{t('optimize.current')}</dt>
        <dd data-testid="optimize-current">{loss(result.currentLogLoss)}</dd>
        <dt>{t('optimize.optimised')}</dt>
        <dd data-testid="optimize-new">{loss(result.logLoss)}</dd>
        <dt>{t('optimize.defaults')}</dt>
        <dd>{loss(result.defaultLogLoss)}</dd>
      </dl>
      <p class="field__hint">{t('optimize.lowerIsBetter')}</p>
      <div class="dialog__actions">
        <button
          type="button"
          class="button"
          onClick={() => {
            optimize.dismiss();
          }}
        >
          {t('optimize.keep')}
        </button>
        <button
          type="button"
          class="button button--primary"
          onClick={() => {
            optimize
              .use()
              .then((saved) => {
                if (saved) toastStore().push({ kind: 'info', messageKey: 'optimize.saved' });
              })
              .catch(report);
          }}
        >
          {t('optimize.use')}
        </button>
      </div>
    </Dialog>
  );
}
