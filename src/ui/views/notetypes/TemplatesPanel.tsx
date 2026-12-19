// Card types and templates of the note type editor (FR-039, FR-040): the card type list with add,
// rename, reorder and delete (standard types; a cloze type has its one card type), and the Front,
// Back and Styling tabs as monospace text areas. Template errors show below the text area, in the
// page as the user types (the pure parser) and after the worker refuses a save (TEMPLATE_ERROR).
import { useSignal } from '@preact/signals';
import { useId, useRef } from 'preact/hooks';
import { t } from '../../i18n';
import { Dialog } from '../decks/Dialog';
import * as ops from './draft';
import type { NotetypeEditorStore, Tab } from './editorStore';

const TABS: ReadonlyArray<{ tab: Tab; label: string }> = [
  { tab: 'front', label: 'notetypes.frontTab' },
  { tab: 'back', label: 'notetypes.backTab' },
  { tab: 'css', label: 'notetypes.cssTab' },
];

export function TemplatesPanel({ store }: { store: NotetypeEditorStore }) {
  const ids = useId();
  const deleting = useSignal(false);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const draft = store.draft.value;
  if (!draft) return null;
  const cloze = draft.notetype.type === 1;
  const index = Math.min(store.selected.value, draft.tmpls.length - 1);
  const tmpl = draft.tmpls[index];
  if (!tmpl) return null;
  const tab = store.tab.value;
  const problems = store.templateProblems.value;
  const current = problems.find((p) => p.index === index && p.side === tab);
  const saveProblem = store.saveProblem.value;
  const errorsId = `${ids}-errors`;

  const moveTo = (to: number): void => {
    store.edit((d) => ops.moveTemplate(d, index, to));
    store.select(to);
  };

  const onTabKey = (event: KeyboardEvent, at: number): void => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (at + step + TABS.length) % TABS.length;
    const entry = TABS[next];
    if (!entry) return;
    store.setTab(entry.tab);
    tabs.current[next]?.focus();
  };

  const label =
    tab === 'css'
      ? t('notetypes.css')
      : t(tab === 'front' ? 'notetypes.frontOf' : 'notetypes.backOf', { name: tmpl.name });
  const value = tab === 'css' ? draft.css : tab === 'front' ? tmpl.qfmt : tmpl.afmt;

  return (
    <section class="notetypes__panel" aria-labelledby={`${ids}-title`}>
      <h3 id={`${ids}-title`}>{t('notetypes.cardTypes')}</h3>
      {cloze && <p class="notetypes__hint">{t('notetypes.clozeCardType')}</p>}
      {saveProblem?.area === 'tmpls' && (
        <p class="notetypes__error" role="alert">
          {saveProblem.reason === 'noteWithoutCards'
            ? t('notetypes.errorNoteWithoutCards')
            : t('notetypes.errorTmpls', { message: saveProblem.message })}
        </p>
      )}
      <div class="notetypes__card-types">
        <div class="field">
          <label class="field__label" for={`${ids}-type`}>
            {t('notetypes.cardType')}
          </label>
          <select
            id={`${ids}-type`}
            class="field__input"
            value={String(index)}
            onChange={(event) => {
              store.select(Number(event.currentTarget.value));
            }}
          >
            {draft.tmpls.map((item, i) => (
              <option key={draft.templateKeys[i]} value={String(i)}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div class="field">
          <label class="field__label" for={`${ids}-name`}>
            {t('notetypes.cardTypeName')}
          </label>
          <input
            id={`${ids}-name`}
            class="field__input"
            type="text"
            value={tmpl.name}
            autoComplete="off"
            onInput={(event) => {
              const name = event.currentTarget.value;
              store.edit((d) => ops.updateTemplate(d, index, { name }));
            }}
          />
        </div>
      </div>
      {!cloze && (
        <div class="notetypes__card-type-actions">
          <button
            type="button"
            class="button"
            onClick={() => {
              store.edit((d) => ops.addTemplate(d, index, (n) => t('notetypes.cardTypeDefault', { n })));
              const next = store.draft.value;
              if (next) store.select(next.tmpls.length - 1);
            }}
          >
            {t('notetypes.addCardType')}
          </button>
          <button
            type="button"
            class="button"
            disabled={index === 0}
            onClick={() => {
              moveTo(index - 1);
            }}
          >
            {t('notetypes.moveCardTypeUp')}
          </button>
          <button
            type="button"
            class="button"
            disabled={index === draft.tmpls.length - 1}
            onClick={() => {
              moveTo(index + 1);
            }}
          >
            {t('notetypes.moveCardTypeDown')}
          </button>
          <button
            type="button"
            class="button"
            disabled={draft.tmpls.length <= 1}
            onClick={() => (deleting.value = true)}
          >
            {t('notetypes.deleteCardType')}
          </button>
        </div>
      )}

      <div class="notetypes__tabs" role="tablist" aria-label={t('notetypes.templates')}>
        {TABS.map((entry, i) => (
          <button
            key={entry.tab}
            ref={(element) => {
              tabs.current[i] = element;
            }}
            type="button"
            role="tab"
            id={`${ids}-tab-${entry.tab}`}
            class="notetypes__tab"
            aria-selected={tab === entry.tab ? 'true' : 'false'}
            aria-controls={`${ids}-panel`}
            tabIndex={tab === entry.tab ? 0 : -1}
            onClick={() => {
              store.setTab(entry.tab);
            }}
            onKeyDown={(event) => {
              onTabKey(event, i);
            }}
          >
            {t(entry.label)}
          </button>
        ))}
      </div>
      <div id={`${ids}-panel`} class="notetypes__tabpanel" role="tabpanel" aria-labelledby={`${ids}-tab-${tab}`}>
        <label class="field__label" for={`${ids}-text`}>
          {label}
        </label>
        <textarea
          id={`${ids}-text`}
          class="notetypes__code"
          rows={10}
          spellcheck={false}
          autoCapitalize="off"
          autoComplete="off"
          value={value}
          aria-invalid={current ? 'true' : undefined}
          aria-describedby={current ? errorsId : undefined}
          onInput={(event) => {
            const text = event.currentTarget.value;
            store.edit((d) =>
              tab === 'css'
                ? ops.setCss(d, text)
                : ops.updateTemplate(d, index, tab === 'front' ? { qfmt: text } : { afmt: text }),
            );
          }}
        />
      </div>
      <div id={errorsId} class="notetypes__errors" role="alert">
        {problems.map((p) => (
          <p key={`${String(p.index)}-${p.side}`} class="notetypes__error">
            {t('notetypes.templateError', {
              side: p.side,
              name: draft.tmpls[p.index]?.name ?? '',
              message: p.message,
              position: p.position + 1,
            })}
          </p>
        ))}
      </div>

      {deleting.value && (
        <Dialog title={t('notetypes.deleteCardType')} onClose={() => (deleting.value = false)}>
          <p class="dialog__text">{t('notetypes.deleteCardTypeQuestion', { name: tmpl.name })}</p>
          <div class="dialog__actions">
            <button type="button" class="button" onClick={() => (deleting.value = false)}>
              {t('notetypes.cancel')}
            </button>
            <button
              type="button"
              class="button button--danger"
              onClick={() => {
                deleting.value = false;
                store.edit((d) => ops.deleteTemplate(d, index));
                store.select(Math.max(0, index - 1));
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
