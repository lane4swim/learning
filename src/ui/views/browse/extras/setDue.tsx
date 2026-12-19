// Set due date (FR-094): "0" today, "1-7" a random day in the range, "!" also sets the interval;
// runs browse.bulk setDue. The worker checks the text again.
import { useSignal } from '@preact/signals';
import { useId } from 'preact/hooks';
import { t } from '../../../i18n';
import { Dialog } from '../../decks/Dialog';
import type { BrowserExtra, ExtraProps } from '../extras';
import './extras.css';

const DAYS = /^\s*(\d{1,5})\s*(?:-\s*(\d{1,5})\s*)?(!)?\s*$/;

/** Whether the worker will accept `text` (the same rule as actions/setDue.ts). */
export function validDays(text: string): boolean {
  const match = DAYS.exec(text);
  if (!match) return false;
  return match[2] === undefined || Number(match[2]) >= Number(match[1]);
}

function SetDueDialog({ store, bulk, close }: ExtraProps) {
  const ids = useId();
  const days = useSignal('');
  const touched = useSignal(false);
  const valid = validDays(days.value);
  const showError = touched.value && days.value !== '' && !valid;
  return (
    <Dialog title={t('browseExtras.setDueTitle')} onClose={close}>
      <form
        class="browse-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          touched.value = true;
          if (!valid) return;
          close();
          void bulk('setDue', { days: days.value.trim() });
        }}
      >
        <p class="dialog__text">{t('browse.selectedCount', { count: store.selectedCount.value })}</p>
        <div class="field">
          <label class="field__label" for={`${ids}-days`}>
            {t('browseExtras.daysLabel')}
          </label>
          <input
            id={`${ids}-days`}
            class="field__input"
            type="text"
            value={days.value}
            autoComplete="off"
            autoCapitalize="off"
            spellcheck={false}
            aria-invalid={showError ? 'true' : undefined}
            aria-describedby={`${ids}-hint${showError ? ` ${ids}-error` : ''}`}
            onInput={(event) => {
              days.value = event.currentTarget.value;
            }}
            onBlur={() => {
              touched.value = true;
            }}
          />
          <span id={`${ids}-hint`} class="field__hint">
            {t('browseExtras.daysHint')}
          </span>
          {showError && (
            <span id={`${ids}-error`} class="field__hint" role="alert">
              {t('browseExtras.invalidDays')}
            </span>
          )}
        </div>
        <div class="dialog__actions">
          <button type="button" class="button" onClick={close}>
            {t('browseExtras.cancel')}
          </button>
          <button type="submit" class="button button--primary" disabled={!valid}>
            {t('browseExtras.setDue')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export const extra: BrowserExtra = {
  id: 'setDue',
  labelKey: 'browseExtras.actionSetDue',
  needs: 'selection',
  order: 50,
  Dialog: SetDueDialog,
};
