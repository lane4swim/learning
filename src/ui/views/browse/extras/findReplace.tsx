// Find and replace (FR-100): plain text or a regular expression, optionally matching case, in one
// field or all fields of the notes of the selection; runs browse.bulk findReplace.
import { useSignal } from '@preact/signals';
import { useEffect, useId } from 'preact/hooks';
import type { NotetypeSummary } from '../../../../worker/services/notetypes';
import { t } from '../../../i18n';
import { Dialog } from '../../decks/Dialog';
import type { BrowserExtra, ExtraProps } from '../extras';
import './extras.css';

function validRegex(source: string): boolean {
  try {
    new RegExp(source);
    return true;
  } catch {
    return false;
  }
}

function FindReplaceDialog({ rpc, store, bulk, close }: ExtraProps) {
  const ids = useId();
  const find = useSignal('');
  const replace = useSignal('');
  const field = useSignal('');
  const regex = useSignal(false);
  const matchCase = useSignal(false);
  const fieldNames = useSignal<string[]>([]);
  useEffect(() => {
    rpc.call<NotetypeSummary[]>('notetypes.list').then(
      (types) => {
        const used = types.filter((type) => type.notes > 0);
        fieldNames.value = [...new Set(used.flatMap((type) => type.fields))].sort((a, b) => a.localeCompare(b));
      },
      () => undefined,
    );
  }, [rpc]);

  const badRegex = regex.value && find.value !== '' && !validRegex(find.value);
  const valid = find.value !== '' && !badRegex;

  return (
    <Dialog title={t('browseExtras.findReplaceTitle')} onClose={close}>
      <form
        class="browse-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          close();
          void bulk('findReplace', {
            find: find.value,
            replace: replace.value,
            regex: regex.value,
            matchCase: matchCase.value,
            ...(field.value === '' ? {} : { fields: [field.value] }),
          });
        }}
      >
        <p class="dialog__text">{t('browseExtras.notesOfSelection', { count: store.selectedCount.value })}</p>
        <div class="field">
          <label class="field__label" for={`${ids}-find`}>
            {t('browseExtras.find')}
          </label>
          <input
            id={`${ids}-find`}
            class="field__input"
            type="text"
            value={find.value}
            autoComplete="off"
            autoCapitalize="off"
            spellcheck={false}
            aria-invalid={badRegex ? 'true' : undefined}
            aria-describedby={badRegex ? `${ids}-error` : undefined}
            onInput={(event) => {
              find.value = event.currentTarget.value;
            }}
          />
          {badRegex && (
            <span id={`${ids}-error`} class="field__hint" role="alert">
              {t('browseExtras.invalidRegex')}
            </span>
          )}
        </div>
        <div class="field">
          <label class="field__label" for={`${ids}-replace`}>
            {t('browseExtras.replaceWith')}
          </label>
          <input
            id={`${ids}-replace`}
            class="field__input"
            type="text"
            value={replace.value}
            autoComplete="off"
            autoCapitalize="off"
            spellcheck={false}
            onInput={(event) => {
              replace.value = event.currentTarget.value;
            }}
          />
        </div>
        <div class="field">
          <label class="field__label" for={`${ids}-field`}>
            {t('browseExtras.in')}
          </label>
          <select
            id={`${ids}-field`}
            class="field__input"
            value={field.value}
            onChange={(event) => {
              field.value = event.currentTarget.value;
            }}
          >
            <option value="">{t('browseExtras.allFields')}</option>
            {fieldNames.value.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <label class="extras-check">
          <input
            type="checkbox"
            checked={regex.value}
            onChange={(event) => {
              regex.value = event.currentTarget.checked;
            }}
          />
          {t('browseExtras.regex')}
        </label>
        <label class="extras-check">
          <input
            type="checkbox"
            checked={matchCase.value}
            onChange={(event) => {
              matchCase.value = event.currentTarget.checked;
            }}
          />
          {t('browseExtras.matchCase')}
        </label>
        <div class="dialog__actions">
          <button type="button" class="button" onClick={close}>
            {t('browseExtras.cancel')}
          </button>
          <button type="submit" class="button button--primary" disabled={!valid}>
            {t('browseExtras.replace')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export const extra: BrowserExtra = {
  id: 'findReplace',
  labelKey: 'browseExtras.actionFindReplace',
  needs: 'selection',
  order: 20,
  Dialog: FindReplaceDialog,
};
