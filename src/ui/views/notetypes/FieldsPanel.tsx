// Fields of the note type editor (FR-037, FR-038): add, rename, reorder with buttons and delete
// (with the note count in the confirmation); per field the sort field, sticky, right-to-left,
// editor font and size, and a description. A rename applies when the name is valid, on Enter or
// when the input loses focus; until then the problem shows below the input.
import { useSignal } from '@preact/signals';
import { useId } from 'preact/hooks';
import { t } from '../../i18n';
import { Dialog } from '../decks/Dialog';
import * as ops from './draft';
import type { DraftField, FieldNameProblem } from './draft';
import type { NotetypeEditorStore } from './editorStore';

function problemText(problem: FieldNameProblem, name: string): string {
  if (problem === 'duplicate') return t('notetypes.problemDuplicate', { name });
  return t(problem === 'empty' ? 'notetypes.problemEmpty' : 'notetypes.problemInvalid');
}

export function FieldsPanel({ store }: { store: NotetypeEditorStore }) {
  const ids = useId();
  const draft = store.draft.value;
  const newName = useSignal('');
  const newProblem = useSignal<FieldNameProblem | null>(null);
  const deleting = useSignal<number | null>(null);
  if (!draft) return null;
  const problem = store.saveProblem.value;

  const add = (): void => {
    const name = newName.value;
    const found = ops.fieldNameProblem(draft, name, null);
    newProblem.value = found;
    if (found) return;
    store.edit((d) => ops.addField(d, name));
    newName.value = '';
  };

  const target = deleting.value === null ? undefined : draft.flds[deleting.value];

  return (
    <section class="notetypes__panel" aria-labelledby={`${ids}-title`}>
      <h3 id={`${ids}-title`}>{t('notetypes.fields')}</h3>
      {problem?.area === 'flds' && (
        <p class="notetypes__error" role="alert">
          {t('notetypes.errorFlds', { message: problem.message })}
        </p>
      )}
      <ol class="notetypes__fields" aria-label={t('notetypes.fields')}>
        {draft.flds.map((field, index) => (
          <FieldRow
            key={draft.fieldKeys[index]}
            store={store}
            field={field}
            index={index}
            count={draft.flds.length}
            sortField={draft.sortf === index}
            onDelete={() => (deleting.value = index)}
          />
        ))}
      </ol>
      <div class="notetypes__add-field">
        <div class="field">
          <label class="field__label" for={`${ids}-new`}>
            {t('notetypes.newField')}
          </label>
          <input
            id={`${ids}-new`}
            class="field__input"
            type="text"
            value={newName.value}
            autoComplete="off"
            aria-invalid={newProblem.value ? 'true' : undefined}
            aria-describedby={newProblem.value ? `${ids}-new-problem` : undefined}
            onInput={(event) => {
              newName.value = event.currentTarget.value;
              newProblem.value = null;
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              add();
            }}
          />
        </div>
        <button type="button" class="button" onClick={add}>
          {t('notetypes.addField')}
        </button>
      </div>
      {newProblem.value && (
        <p id={`${ids}-new-problem`} class="notetypes__error">
          {problemText(newProblem.value, newName.value)}
        </p>
      )}
      {target && deleting.value !== null && (
        <Dialog title={t('notetypes.deleteFieldTitle')} onClose={() => (deleting.value = null)}>
          <p class="dialog__text">
            {t('notetypes.deleteFieldQuestion', { name: target.name, count: store.noteCount.value })}
          </p>
          <div class="dialog__actions">
            <button type="button" class="button" onClick={() => (deleting.value = null)}>
              {t('notetypes.cancel')}
            </button>
            <button
              type="button"
              class="button button--danger"
              onClick={() => {
                const index = deleting.value;
                deleting.value = null;
                if (index !== null) store.edit((d) => ops.deleteField(d, index));
              }}
            >
              {t('notetypes.delete')}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

interface FieldRowProps {
  store: NotetypeEditorStore;
  field: DraftField;
  index: number;
  count: number;
  sortField: boolean;
  onDelete: () => void;
}

function FieldRow({ store, field, index, count, sortField, onDelete }: FieldRowProps) {
  const ids = useId();
  // The typed name while it differs from the stored one; null shows the field's name.
  const text = useSignal<string | null>(null);
  const problem = useSignal<FieldNameProblem | null>(null);
  const shown = text.value ?? field.name;

  const commit = (): void => {
    const draft = store.draft.value;
    const typed = text.value;
    if (!draft || typed === null || typed === field.name) {
      text.value = null;
      problem.value = null;
      return;
    }
    const found = ops.fieldNameProblem(draft, typed, index);
    problem.value = found;
    if (found) return;
    text.value = null;
    store.edit((d) => ops.renameField(d, index, typed));
  };

  const update = (patch: Partial<Omit<DraftField, 'ord' | 'name'>>): void => {
    store.edit((d) => ops.updateField(d, index, patch));
  };

  return (
    <li class="notetypes__field">
      <div class="notetypes__field-row">
        <input
          class="field__input notetypes__field-name"
          type="text"
          value={shown}
          autoComplete="off"
          aria-label={t('notetypes.fieldName', { n: index + 1 })}
          aria-invalid={problem.value ? 'true' : undefined}
          aria-describedby={problem.value ? `${ids}-problem` : undefined}
          onInput={(event) => {
            text.value = event.currentTarget.value;
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            commit();
          }}
        />
        <button
          type="button"
          class="button"
          disabled={index === 0}
          aria-label={t('notetypes.moveUp', { name: field.name })}
          onClick={() => {
            store.edit((d) => ops.moveField(d, index, index - 1));
          }}
        >
          {t('notetypes.up')}
        </button>
        <button
          type="button"
          class="button"
          disabled={index === count - 1}
          aria-label={t('notetypes.moveDown', { name: field.name })}
          onClick={() => {
            store.edit((d) => ops.moveField(d, index, index + 1));
          }}
        >
          {t('notetypes.down')}
        </button>
        <button
          type="button"
          class="button"
          disabled={count <= 1}
          aria-label={t('notetypes.deleteField', { name: field.name })}
          onClick={onDelete}
        >
          {t('notetypes.delete')}
        </button>
      </div>
      {problem.value && (
        <p id={`${ids}-problem`} class="notetypes__error">
          {problemText(problem.value, shown)}
        </p>
      )}
      <details class="notetypes__field-options">
        <summary>{t('notetypes.fieldOptionsOf', { name: field.name })}</summary>
        <label class="notetypes__check">
          <input
            type="radio"
            name="notetype-sort-field"
            checked={sortField}
            onChange={() => {
              store.edit((d) => ops.setSortField(d, index));
            }}
          />
          <span>{t('notetypes.sortBy', { name: field.name })}</span>
        </label>
        <label class="notetypes__check">
          <input
            type="checkbox"
            checked={field.sticky}
            onChange={(event) => {
              update({ sticky: event.currentTarget.checked });
            }}
          />
          <span>{t('notetypes.sticky', { name: field.name })}</span>
        </label>
        <label class="notetypes__check">
          <input
            type="checkbox"
            checked={field.rtl}
            onChange={(event) => {
              update({ rtl: event.currentTarget.checked });
            }}
          />
          <span>{t('notetypes.rtl', { name: field.name })}</span>
        </label>
        <div class="notetypes__option-inputs">
          <label class="field">
            <span class="field__label">{t('notetypes.font', { name: field.name })}</span>
            <input
              class="field__input"
              type="text"
              value={field.font}
              onChange={(event) => {
                update({ font: event.currentTarget.value });
              }}
            />
          </label>
          <label class="field">
            <span class="field__label">{t('notetypes.size', { name: field.name })}</span>
            <input
              class="field__input"
              type="number"
              min={6}
              max={200}
              value={String(field.size)}
              onChange={(event) => {
                const size = Number(event.currentTarget.value);
                if (Number.isFinite(size) && size >= 6 && size <= 200) update({ size: Math.round(size) });
              }}
            />
          </label>
          <label class="field notetypes__description">
            <span class="field__label">{t('notetypes.description', { name: field.name })}</span>
            <input
              class="field__input"
              type="text"
              value={field.description ?? ''}
              onChange={(event) => {
                update({ description: event.currentTarget.value });
              }}
            />
          </label>
        </div>
      </details>
    </li>
  );
}
