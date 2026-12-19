// Reposition new cards (FR-094): start, step, random order and shifting the other new cards; runs
// browse.bulk reposition. Cards that are not new are left as they are.
import { useSignal } from '@preact/signals';
import { useId } from 'preact/hooks';
import { t } from '../../../i18n';
import { Dialog } from '../../decks/Dialog';
import type { BrowserExtra, ExtraProps } from '../extras';
import './extras.css';
import { intOrNull } from './format';

function RepositionDialog({ store, bulk, close }: ExtraProps) {
  const ids = useId();
  const start = useSignal('0');
  const step = useSignal('1');
  const randomize = useSignal(false);
  const shift = useSignal(false);
  const startValue = intOrNull(start.value);
  const stepValue = intOrNull(step.value);
  const valid = startValue !== null && stepValue !== null && stepValue >= 1;
  return (
    <Dialog title={t('browseExtras.repositionTitle')} onClose={close}>
      <form
        class="browse-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          close();
          void bulk('reposition', {
            start: startValue,
            step: stepValue,
            randomize: randomize.value,
            shift: shift.value,
          });
        }}
      >
        <p class="dialog__text">{t('browseExtras.repositionText', { count: store.selectedCount.value })}</p>
        <div class="field">
          <label class="field__label" for={`${ids}-start`}>
            {t('browseExtras.start')}
          </label>
          <input
            id={`${ids}-start`}
            class="field__input"
            type="text"
            inputMode="numeric"
            value={start.value}
            aria-invalid={startValue === null ? 'true' : undefined}
            onInput={(event) => {
              start.value = event.currentTarget.value;
            }}
          />
        </div>
        <div class="field">
          <label class="field__label" for={`${ids}-step`}>
            {t('browseExtras.step')}
          </label>
          <input
            id={`${ids}-step`}
            class="field__input"
            type="text"
            inputMode="numeric"
            value={step.value}
            aria-invalid={stepValue === null || stepValue < 1 ? 'true' : undefined}
            onInput={(event) => {
              step.value = event.currentTarget.value;
            }}
          />
        </div>
        <label class="extras-check">
          <input
            type="checkbox"
            checked={randomize.value}
            onChange={(event) => {
              randomize.value = event.currentTarget.checked;
            }}
          />
          {t('browseExtras.randomize')}
        </label>
        <label class="extras-check">
          <input
            type="checkbox"
            checked={shift.value}
            onChange={(event) => {
              shift.value = event.currentTarget.checked;
            }}
          />
          {t('browseExtras.shift')}
        </label>
        <div class="dialog__actions">
          <button type="button" class="button" onClick={close}>
            {t('browseExtras.cancel')}
          </button>
          <button type="submit" class="button button--primary" disabled={!valid}>
            {t('browseExtras.reposition')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export const extra: BrowserExtra = {
  id: 'reposition',
  labelKey: 'browseExtras.actionReposition',
  needs: 'selection',
  order: 40,
  Dialog: RepositionDialog,
};
