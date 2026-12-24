// Live preview of the note type editor (FR-040, FR-067): the unsaved draft rendered in the page
// for the selected note, front or back, in the card view (IU-031).
import { useId } from 'preact/hooks';
import { CardView } from '../../cardview/CardView';
import { t } from '../../i18n';
import { settingsStore } from '../../state/settingsStore';
import type { NotetypeEditorStore } from './editorStore';

export function Preview({ store }: { store: NotetypeEditorStore }) {
  const ids = useId();
  const draft = store.draft.value;
  if (!draft) return null;
  const result = store.preview.value;
  const samples = store.samples.value;
  const cloze = draft.notetype.type === 1;
  const tmpl = draft.tmpls[Math.min(store.selected.value, draft.tmpls.length - 1)];

  return (
    <section class="notetypes__preview" aria-label={t('notetypes.preview')}>
      <h3>{t('notetypes.preview')}</h3>
      <div class="notetypes__preview-controls">
        {samples.length > 0 ? (
          <div class="field">
            <label class="field__label" for={`${ids}-note`}>
              {t('notetypes.previewNote')}
            </label>
            <select
              id={`${ids}-note`}
              class="field__input"
              value={String(store.sampleId.value ?? '')}
              onChange={(event) => {
                void store.chooseSample(Number(event.currentTarget.value));
              }}
            >
              {samples.map((sample) => (
                <option key={sample.id} value={String(sample.id)}>
                  {sample.label}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p class="notetypes__hint">{t('notetypes.previewPlaceholders')}</p>
        )}
        <fieldset class="notetypes__sides" role="radiogroup">
          <legend>{t('notetypes.previewSide')}</legend>
          {(['front', 'back'] as const).map((side) => (
            <label key={side} class="notetypes__check">
              <input
                type="radio"
                name={`${ids}-side`}
                checked={store.side.value === side}
                onChange={() => {
                  store.setSide(side);
                }}
              />
              <span>{t(side === 'front' ? 'notetypes.previewFront' : 'notetypes.previewBack')}</span>
            </label>
          ))}
        </fieldset>
      </div>
      {!cloze && tmpl && <p class="notetypes__hint">{t('notetypes.previewCardType', { name: tmpl.name })}</p>}
      {result?.ok ? (
        <div class="notetypes__card">
          <CardView card={result.card} nightMode={settingsStore().nightMode.value} />
        </div>
      ) : (
        <p class="notetypes__hint">{t('notetypes.previewBroken')}</p>
      )}
    </section>
  );
}
