// Deck dialogs (FR-026, §10.4, §10.5): name entry for create and rename with inline validation,
// and delete with the card count and typed confirmation.
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { RecallError, toRecallError } from '../../../shared/errors';
import { t } from '../../i18n';
import type { DeletionCount } from '../../state/deckTreeStore';
import { toastStore } from '../../state/toastStore';
import { Dialog } from './Dialog';

export interface NameDialogProps {
  title: string;
  initial?: string;
  submit: (name: string) => Promise<unknown>;
  onClose: () => void;
}

/** VALIDATION reasons with their own message; anything else goes to a toast. */
const REASONS = ['empty', 'emptyLevel', 'spaces', 'duplicate', 'ownSubdeck', 'filteredParent'];

function nameError(error: RecallError): string | null {
  if (error.code !== 'VALIDATION') return null;
  const details = error.details as { reason?: unknown } | undefined;
  const reason = typeof details?.reason === 'string' ? details.reason : '';
  return REASONS.includes(reason) ? t(`decks.error.${reason}`) : t('app.error.VALIDATION');
}

export function NameDialog({ title, initial = '', submit, onClose }: NameDialogProps) {
  const value = useSignal(initial);
  const error = useSignal<string | null>(null);
  const busy = useSignal(false);

  const onSubmit = async (event: Event): Promise<void> => {
    event.preventDefault();
    if (busy.value) return;
    busy.value = true;
    try {
      await submit(value.value);
      onClose();
    } catch (caught) {
      const recall = toRecallError(caught);
      const message = nameError(recall);
      if (message === null) toastStore().reportError(recall);
      error.value = message;
    } finally {
      busy.value = false;
    }
  };

  return (
    <Dialog title={title} onClose={onClose}>
      <form class="dialog__form" onSubmit={(event) => void onSubmit(event)} noValidate>
        <label class="field">
          <span class="field__label">{t('decks.nameLabel')}</span>
          <input
            class="field__input"
            type="text"
            value={value.value}
            autoComplete="off"
            autoCapitalize="sentences"
            spellcheck={false}
            aria-invalid={error.value ? 'true' : 'false'}
            aria-describedby="deck-name-hint deck-name-error"
            onInput={(event) => {
              value.value = event.currentTarget.value;
              error.value = null;
            }}
          />
        </label>
        <p id="deck-name-hint" class="field__hint">
          {t('decks.nameHint')}
        </p>
        <p id="deck-name-error" class="field__error" role="alert">
          {error.value ?? ''}
        </p>
        <div class="dialog__actions">
          <button type="button" class="button" onClick={onClose}>
            {t('decks.cancel')}
          </button>
          <button type="submit" class="button button--primary" disabled={busy.value}>
            {t('decks.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export interface DeleteDialogProps {
  deck: { id: number; name: string; label: string };
  info: (id: number) => Promise<DeletionCount>;
  remove: (id: number) => Promise<unknown>;
  onClose: () => void;
}

export function DeleteDialog({ deck, info, remove, onClose }: DeleteDialogProps) {
  const count = useSignal<DeletionCount | null>(null);
  const typed = useSignal('');
  const busy = useSignal(false);

  useEffect(() => {
    info(deck.id).then(
      (result) => {
        count.value = result;
      },
      (error: unknown) => {
        toastStore().reportError(error);
        onClose();
      },
    );
    // Counted once per deck; the callbacks are new on every render of the parent.
  }, [deck.id]);

  const confirmed = typed.value.trim() === deck.label && count.value !== null;

  const onConfirm = async (): Promise<void> => {
    if (!confirmed || busy.value) return;
    busy.value = true;
    try {
      await remove(deck.id);
      toastStore().push({ kind: 'info', messageKey: 'decks.deleted' });
      onClose();
    } catch (error) {
      toastStore().reportError(error);
      busy.value = false;
    }
  };

  return (
    <Dialog title={t('decks.deleteTitle')} onClose={onClose}>
      <p class="dialog__text">{t('decks.deleteQuestion', { name: deck.name })}</p>
      <p class="dialog__text" aria-live="polite">
        {count.value === null ? t('decks.deleteCounting') : t('decks.deleteCount', { ...count.value })}
      </p>
      {deck.id === 1 && <p class="dialog__text">{t('decks.deleteDefault')}</p>}
      <label class="field">
        <span class="field__label">{t('decks.deleteConfirmLabel', { name: deck.label })}</span>
        <input
          class="field__input"
          type="text"
          value={typed.value}
          autoComplete="off"
          autoCapitalize="off"
          spellcheck={false}
          onInput={(event) => {
            typed.value = event.currentTarget.value;
          }}
        />
      </label>
      <div class="dialog__actions">
        <button type="button" class="button" onClick={onClose}>
          {t('decks.cancel')}
        </button>
        <button
          type="button"
          class="button button--danger"
          disabled={!confirmed || busy.value}
          onClick={() => void onConfirm()}
        >
          {t('decks.delete')}
        </button>
      </div>
    </Dialog>
  );
}
