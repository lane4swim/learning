// SCR-002 Add note (FR-045…FR-048, FR-052, FR-067; route add, optional ?deck=&notetype=): note
// type and deck, the field editors, tags, Add with Ctrl/Cmd+Enter (notes.add), sticky fields,
// the duplicate warning and the preview. Without an RPC client only the heading renders.
import { useSignal } from '@preact/signals';
import { useCallback, useContext, useEffect, useMemo, useRef } from 'preact/hooks';
import { RpcContext } from '../../app/RpcContext';
import type { FieldEditorHandle } from '../../components/fieldEditor/FieldEditor';
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';
import type { ViewProps } from '../../routes';
import { createEditorStore } from '../../state/editorStore';
import type { RpcClient } from '../../state/rpcClient';
import { toastStore } from '../../state/toastStore';
import '../decks/decks.css';
import { NoteEditor } from './NoteEditor';

const idParam = (value: string | undefined): number | undefined => {
  const n = Number(value);
  return value !== undefined && Number.isSafeInteger(n) ? n : undefined;
};

export default function AddView({ route }: ViewProps) {
  const rpc = useContext(RpcContext);
  if (!rpc) {
    return (
      <section class="view add" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.add')}</h2>
      </section>
    );
  }
  return <AddScreen rpc={rpc} deckId={idParam(route.query.deck)} notetypeId={idParam(route.query.notetype)} />;
}

function AddScreen({
  rpc,
  deckId,
  notetypeId,
}: {
  rpc: RpcClient;
  deckId?: number | undefined;
  notetypeId?: number | undefined;
}) {
  const store = useMemo(() => createEditorStore(rpc), [rpc]);
  const added = useSignal(false);
  const first = useRef<FieldEditorHandle | null>(null);
  const setFirst = useCallback((handle: FieldEditorHandle | null) => {
    first.current = handle;
  }, []);

  useEffect(
    () => () => {
      store.dispose();
    },
    [store],
  );
  useEffect(() => {
    void store.loadAdd({ deckId, notetypeId });
  }, [store, deckId, notetypeId]);

  const submit = async (): Promise<void> => {
    try {
      const result = await store.add();
      if (!result) return;
      added.value = true;
      first.current?.focus();
    } catch (error) {
      toastStore().reportError(error);
    }
  };

  const status = store.status.value;
  const empty = status === 'ready' && (store.notetypes.value.length === 0 || store.decks.value.length === 0);
  return (
    <section class="view add" aria-labelledby="view-title">
      <h2 id="view-title">{t('views.add')}</h2>
      {status === 'loading' ? (
        <p role="status">{t('common.loading')}</p>
      ) : status !== 'ready' || empty ? (
        <div role="alert">
          <p>
            {t(
              status !== 'ready'
                ? 'editor.loadError'
                : store.notetypes.value.length === 0
                  ? 'editor.noNotetypes'
                  : 'editor.noDecks',
            )}
          </p>
          <Link to={{ name: 'decks' }}>{t('editor.backToDecks')}</Link>
        </div>
      ) : (
        <NoteEditor
          store={store}
          mode="add"
          onSubmit={() => void submit()}
          onEdit={() => {
            added.value = false;
          }}
          status={added.value ? t('editor.added') : null}
          firstEditor={setFirst}
        />
      )}
    </section>
  );
}
