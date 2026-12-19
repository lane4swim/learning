// SCR-007 note type editor (FR-037…FR-040): fields, card types, templates and CSS of one note type,
// with a live preview of the unsaved draft. Save sends the draft to notetypes.save; a template that
// does not parse is never sent.
import { useEffect, useMemo } from 'preact/hooks';
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';
import type { RpcClient } from '../../state/rpcClient';
import { toastStore } from '../../state/toastStore';
import { createNotetypeEditorStore, type NotetypeEditorStore } from './editorStore';
import { FieldsPanel } from './FieldsPanel';
import { Preview } from './Preview';
import { TemplatesPanel } from './TemplatesPanel';

export function NotetypeEditor({ rpc, id }: { rpc: RpcClient; id: number }) {
  const store = useMemo(() => createNotetypeEditorStore(rpc), [rpc]);
  useEffect(() => {
    void store.load(id);
  }, [store, id]);

  const status = store.status.value;
  const draft = store.draft.value;
  return (
    <section class="view notetypes notetypes--editor" aria-labelledby="view-title">
      <h2 id="view-title">
        {draft && status === 'ready' ? t('notetypes.editTitle', { name: draft.notetype.name }) : t('views.notetypes')}
      </h2>
      <Link class="notetypes__back" to={{ name: 'notetypes' }}>
        {t('notetypes.backToList')}
      </Link>
      {status === 'loading' && !draft ? (
        <p role="status">{t('common.loading')}</p>
      ) : status === 'notFound' || status === 'error' ? (
        <p role="alert">{t(status === 'notFound' ? 'notetypes.notFound' : 'notetypes.loadError')}</p>
      ) : draft ? (
        <Editor store={store} />
      ) : null}
    </section>
  );
}

function Editor({ store }: { store: NotetypeEditorStore }) {
  const problem = store.saveProblem.value;
  const onSave = async (): Promise<void> => {
    try {
      const result = await store.save();
      if (result) toastStore().push({ kind: 'info', messageKey: 'notetypes.saved' });
    } catch (error) {
      toastStore().reportError(error);
    }
  };

  return (
    <>
      {problem && (problem.area === 'name' || problem.area === 'other') && (
        <p class="notetypes__error" role="alert">
          {t(problem.area === 'name' ? 'notetypes.errorName' : 'notetypes.errorOther', { message: problem.message })}
        </p>
      )}
      <div class="notetypes__layout">
        <div class="notetypes__panels">
          <FieldsPanel store={store} />
          <TemplatesPanel store={store} />
        </div>
        <Preview store={store} />
      </div>
      <div class="notetypes__savebar">
        {store.dirty.value && <span class="notetypes__unsaved">{t('notetypes.unsaved')}</span>}
        <button
          type="button"
          class="button"
          disabled={!store.dirty.value || store.busy.value}
          onClick={() => {
            store.discard();
          }}
        >
          {t('notetypes.discard')}
        </button>
        <button type="button" class="button button--primary" disabled={store.busy.value} onClick={() => void onSave()}>
          {t('notetypes.save')}
        </button>
      </div>
    </>
  );
}
