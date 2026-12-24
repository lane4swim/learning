// Card preview of the draft (FR-067): render.card with the note draft, shown in the card view
// (IU-031). The side and, for notes with several cards, the card are chosen here.
import { useId } from 'preact/hooks';
import { CardView } from '../../cardview/CardView';
import { t } from '../../i18n';
import { settingsStore } from '../../state/settingsStore';
import type { EditorStore } from '../../state/editorStore';

export function Preview({ id, store }: { id: string; store: EditorStore }) {
  const ids = useId();
  const state = store.preview.value;
  const cloze = store.notetype.value?.type === 1;
  const ords = state.ords;
  return (
    <section id={id} class="note-preview" aria-label={t('editor.preview')}>
      <div class="note-preview__controls">
        <fieldset class="note-preview__sides" role="radiogroup" aria-label={t('editor.previewSide')}>
          {(['front', 'back'] as const).map((side) => (
            <label key={side} class="note-preview__side">
              <input
                type="radio"
                name={`${ids}-side`}
                value={side}
                checked={state.side === side}
                onChange={() => {
                  store.setPreviewSide(side);
                }}
              />
              <span>{t(side === 'front' ? 'editor.previewFront' : 'editor.previewBack')}</span>
            </label>
          ))}
        </fieldset>
        {ords && ords.length > 1 && (
          <div class="field">
            <label for={`${ids}-card`}>{t('editor.previewCard')}</label>
            <select
              id={`${ids}-card`}
              value={String(state.ord)}
              onChange={(event) => {
                store.setPreviewOrd(Number(event.currentTarget.value));
              }}
            >
              {ords.map((ord) => (
                <option key={ord} value={String(ord)}>
                  {t('editor.previewCardN', { n: ord + 1 })}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {state.error !== null ? (
        <p class="note-editor__error" role="alert">
          {t('editor.previewError', { message: state.error })}
        </p>
      ) : cloze && ords?.length === 0 ? (
        <p>{t('editor.previewNoCloze')}</p>
      ) : state.card ? (
        <div class="note-preview__card" role="region" aria-label={t('editor.previewCard')}>
          <CardView card={state.card} nightMode={settingsStore().nightMode.value} />
        </div>
      ) : (
        <p role="status">{t('editor.previewLoading')}</p>
      )}
    </section>
  );
}
