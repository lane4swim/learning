// SCR-002 Edit note (FR-049, FR-050, FR-078; route edit/:noteId): the note's fields and tags in
// the same editor as Add, Save (notes.update) and back to the previous screen (the review screen
// rebuilds its session and shows the edited card, D-43), Delete note with an undo toast.
// Without an RPC client only the heading renders.
import { useContext, useEffect, useMemo } from 'preact/hooks';
import { RpcContext } from '../../app/RpcContext';
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';
import type { ViewProps } from '../../routes';
import { createEditorStore } from '../../state/editorStore';
import type { RpcClient } from '../../state/rpcClient';
import { routeStore } from '../../state/routeStore';
import { toastStore } from '../../state/toastStore';
import '../decks/decks.css';
import { NoteEditor } from '../add/NoteEditor';

export default function EditView({ route }: ViewProps) {
  const rpc = useContext(RpcContext);
  if (!rpc) {
    return (
      <section class="view edit" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.edit')}</h2>
      </section>
    );
  }
  return <EditScreen rpc={rpc} noteId={Number(route.params.noteId)} />;
}

/** Back to the screen the user came from; the deck list when the edit screen was opened directly. */
function goBack(): void {
  if (window.history.length > 1) window.history.back();
  else routeStore().navigate({ name: 'decks' }, { replace: true });
}

function EditScreen({ rpc, noteId }: { rpc: RpcClient; noteId: number }) {
  const store = useMemo(() => createEditorStore(rpc), [rpc]);
  useEffect(
    () => () => {
      store.dispose();
    },
    [store],
  );
  useEffect(() => {
    void store.loadEdit(noteId);
  }, [store, noteId]);

  const save = async (): Promise<void> => {
    try {
      const result = await store.save();
      if (!result) return;
      if (result.warnings.length > 0) toastStore().push({ kind: 'info', messageKey: 'editor.clozeLost' });
      else if (result.changed) toastStore().push({ kind: 'info', messageKey: 'editor.saved' });
      goBack();
    } catch (error) {
      toastStore().reportError(error);
    }
  };

  const remove = async (): Promise<void> => {
    try {
      await store.remove();
    } catch (error) {
      toastStore().reportError(error);
      return;
    }
    toastStore().push({
      kind: 'info',
      messageKey: 'editor.deleted',
      action: {
        labelKey: 'editor.undo',
        run: async () => {
          try {
            await rpc.call('undo');
            toastStore().push({ kind: 'info', messageKey: 'editor.undone' });
          } catch (error) {
            toastStore().reportError(error);
          }
        },
      },
    });
    goBack();
  };

  const status = store.status.value;
  return (
    <section class="view edit" aria-labelledby="view-title">
      <h2 id="view-title">{t('views.edit')}</h2>
      {status === 'loading' ? (
        <p role="status">{t('common.loading')}</p>
      ) : status !== 'ready' ? (
        <div role="alert">
          <p>{t(status === 'notFound' ? 'editor.notFound' : 'editor.loadError')}</p>
          <Link to={{ name: 'decks' }}>{t('editor.backToDecks')}</Link>
        </div>
      ) : (
        <NoteEditor
          store={store}
          mode="edit"
          onSubmit={() => void save()}
          actions={
            <>
              <button type="button" class="button" onClick={goBack}>
                {t('editor.cancel')}
              </button>
              <button
                type="button"
                class="button button--danger"
                disabled={store.busy.value}
                onClick={() => void remove()}
              >
                {t('editor.deleteNote')}
              </button>
            </>
          }
        />
      )}
    </section>
  );
}
