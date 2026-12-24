// The note form of SCR-002, shared by the Add and Edit screens: note type and deck (Add) or the
// note type's name (Edit), one field editor per field with its sticky toggle (Add), one toolbar
// for the field that had the focus last, tags, the inline error and duplicate warning, the
// actions and the preview. Ctrl/Cmd+Enter submits from anywhere in the form.
import { useSignal } from '@preact/signals';
import { createRef, type ComponentChildren } from 'preact';
import { useEffect, useId, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { FieldEditor, type FieldEditorHandle } from '../../components/fieldEditor/FieldEditor';
import { FieldToolbar } from '../../components/fieldEditor/FieldToolbar';
import { TagInput } from '../../components/tagInput/TagInput';
import { t } from '../../i18n';
import type { EditorStore, FieldProblem } from '../../state/editorStore';
import { toastStore } from '../../state/toastStore';
import { Preview } from './Preview';
import './editor.css';

export interface NoteEditorProps {
  store: EditorStore;
  mode: 'add' | 'edit';
  onSubmit: () => void;
  /** Called when the user edits a field (the Add screen clears its "added" notice). */
  onEdit?: () => void;
  /** Buttons after the submit button. */
  actions?: ComponentChildren;
  /** A notice under the actions ("Note added."). */
  status?: string | null;
  /** Receives the first field's editor, to focus it after Add. */
  firstEditor?: (handle: FieldEditorHandle | null) => void;
}

const PROBLEM_KEYS: Record<FieldProblem, string> = {
  firstFieldEmpty: 'editor.firstFieldEmpty',
  noCloze: 'editor.noCloze',
  noCards: 'editor.noCards',
};

export function NoteEditor({ store, mode, onSubmit, onEdit, actions, status, firstEditor }: NoteEditorProps) {
  const ids = useId();
  const notetype = store.notetype.value;
  const fieldNames = notetype?.fields ?? [];
  const fields = store.fields.value;
  const sticky = store.sticky.value;
  const problem = store.problem.value;
  const active = useSignal<FieldEditorHandle | null>(null);
  const previewOpen = store.preview.value.open;
  const fieldKey = `${String(notetype?.id ?? 0)}:${fieldNames.join('\u0001')}`;
  const refs = useMemo(() => fieldNames.map(() => createRef<FieldEditorHandle>()), [fieldKey]);
  const form = useRef<HTMLDivElement>(null);
  const submit = useRef(onSubmit);
  submit.current = onSubmit;

  // Ctrl/Cmd+Enter submits and Ctrl/Cmd+Shift+P toggles the preview (D-76) from anywhere in the
  // form, the editors' shadow roots included (keydown is composed). P is matched by key position.
  const storeRef = useRef(store);
  storeRef.current = store;
  useLayoutEffect(() => {
    const element = form.current;
    if (!element) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        submit.current();
      } else if ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.code === 'KeyP') {
        event.preventDefault();
        storeRef.current.setPreviewOpen(!storeRef.current.preview.value.open);
      }
    };
    element.addEventListener('keydown', onKeyDown);
    return () => {
      element.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    active.value = refs[0]?.current ?? null;
    firstEditor?.(refs[0]?.current ?? null);
  }, [refs, active, firstEditor]);

  const errorId = `${ids}-error`;
  const problemText = problem ? t(PROBLEM_KEYS[problem]) : null;

  return (
    <div class="note-editor" ref={form}>
      {mode === 'add' ? (
        <div class="note-editor__choice">
          <div class="field">
            <label for={`${ids}-type`}>{t('editor.noteType')}</label>
            <select
              id={`${ids}-type`}
              value={String(notetype?.id ?? '')}
              onChange={(event) => {
                store.setNotetype(Number(event.currentTarget.value));
              }}
            >
              {store.notetypes.value.map((nt) => (
                <option key={nt.id} value={String(nt.id)}>
                  {nt.name}
                </option>
              ))}
            </select>
          </div>
          <div class="field">
            <label for={`${ids}-deck`}>{t('editor.deck')}</label>
            <select
              id={`${ids}-deck`}
              value={String(store.deckId.value ?? '')}
              onChange={(event) => {
                store.setDeck(Number(event.currentTarget.value));
              }}
            >
              {store.decks.value.map((deck) => (
                <option key={deck.id} value={String(deck.id)}>
                  {deck.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : (
        <p class="note-editor__type">
          {t('editor.noteType')}: <strong>{notetype?.name}</strong>
        </p>
      )}

      <div class="note-editor__toolbar">
        <FieldToolbar editor={active.value} />
      </div>

      <div class="note-editor__fields">
        {fieldNames.map((name, index) => {
          const labelId = `${ids}-field-${String(index)}`;
          const invalid = index === 0 && problem === 'firstFieldEmpty';
          return (
            <div key={`${fieldKey}-${String(index)}`} class="note-field" role="group" aria-labelledby={labelId}>
              <div class="note-field__head">
                <span id={labelId} class="note-field__name">
                  {name}
                </span>
                {mode === 'add' && (
                  <button
                    type="button"
                    class="note-field__sticky"
                    aria-pressed={sticky[index] ?? false}
                    aria-label={t('editor.keep', { field: name })}
                    title={t('editor.keep', { field: name })}
                    onClick={() => {
                      store.toggleSticky(index);
                    }}
                  >
                    <span class="note-field__pin" aria-hidden="true" data-glyph="📌︎" />
                  </button>
                )}
              </div>
              <FieldEditor
                label={name}
                value={fields[index] ?? ''}
                handleRef={refs[index]}
                invalid={invalid}
                errorText={invalid ? (problemText ?? undefined) : undefined}
                nextCloze={(same) => store.nextCloze(same)}
                onImage={(file) => store.storeImage(file)}
                onImageError={() => {
                  toastStore().push({ kind: 'error', messageKey: 'editor.imageFailed' });
                }}
                onFocus={() => {
                  active.value = refs[index]?.current ?? null;
                }}
                onInput={(html) => {
                  store.setField(index, html);
                  onEdit?.();
                }}
              />
              {index === 0 && problemText && (
                <p id={errorId} class="note-editor__error" role="alert">
                  {problemText}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div class="note-editor__tags">
        <label for={`${ids}-tags`}>{t('editor.tags')}</label>
        <TagInput
          inputId={`${ids}-tags`}
          label={t('editor.tags')}
          tags={store.tags.value}
          onChange={(next) => {
            store.setTags(next);
            onEdit?.();
          }}
          suggest={(prefix) => store.suggestTags(prefix)}
        />
      </div>

      <div class="note-editor__actions">
        <button
          type="button"
          class="button button--primary"
          title={t(mode === 'add' ? 'editor.addHint' : 'editor.saveHint')}
          disabled={store.busy.value}
          onClick={onSubmit}
        >
          {t(mode === 'add' ? 'editor.add' : 'editor.save')}
        </button>
        <button
          type="button"
          class="button"
          title={t('editor.previewHint')}
          aria-expanded={previewOpen}
          aria-controls={previewOpen ? `${ids}-preview` : undefined}
          onClick={() => {
            store.setPreviewOpen(!previewOpen);
          }}
        >
          {t('editor.preview')}
        </button>
        {actions}
      </div>

      <div class="note-editor__notices" aria-live="polite">
        {status && <p class="note-editor__status">{status}</p>}
        {store.duplicate.value && <p class="note-editor__warning">{t('editor.duplicate')}</p>}
      </div>

      {previewOpen && <Preview id={`${ids}-preview`} store={store} />}
    </div>
  );
}
