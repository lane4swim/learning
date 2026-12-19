// Reset (Forget, FR-094): the selected cards go back to the new cards, at their original position
// where one is stored, optionally with reps and lapses cleared; runs browse.bulk reset.
import { useSignal } from '@preact/signals';
import { t } from '../../../i18n';
import { Dialog } from '../../decks/Dialog';
import type { BrowserExtra, ExtraProps } from '../extras';
import './extras.css';

function ResetDialog({ store, bulk, close }: ExtraProps) {
  const restorePosition = useSignal(true);
  const resetCounts = useSignal(false);
  return (
    <Dialog title={t('browseExtras.resetTitle')} onClose={close}>
      <form
        class="browse-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          close();
          void bulk('reset', { restorePosition: restorePosition.value, resetCounts: resetCounts.value });
        }}
      >
        <p class="dialog__text">{t('browseExtras.resetText', { count: store.selectedCount.value })}</p>
        <label class="extras-check">
          <input
            type="checkbox"
            checked={restorePosition.value}
            onChange={(event) => {
              restorePosition.value = event.currentTarget.checked;
            }}
          />
          {t('browseExtras.restorePosition')}
        </label>
        <label class="extras-check">
          <input
            type="checkbox"
            checked={resetCounts.value}
            onChange={(event) => {
              resetCounts.value = event.currentTarget.checked;
            }}
          />
          {t('browseExtras.resetCounts')}
        </label>
        <div class="dialog__actions">
          <button type="button" class="button" onClick={close}>
            {t('browseExtras.cancel')}
          </button>
          <button type="submit" class="button button--primary">
            {t('browseExtras.reset')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export const extra: BrowserExtra = {
  id: 'reset',
  labelKey: 'browseExtras.actionReset',
  needs: 'selection',
  order: 30,
  Dialog: ResetDialog,
};
