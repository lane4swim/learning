// Browser editor pane (SCR-005): the note of the active row in the field editor of IU-042 (the
// shared note form), saved with notes.update; the list reloads its rows afterwards.
import { useEffect, useMemo } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { t } from '../../i18n';
import { createEditorStore } from '../../state/editorStore';
import type { RpcClient } from '../../state/rpcClient';
import { toastStore } from '../../state/toastStore';
import { NoteEditor } from '../add/NoteEditor';

export interface EditorPaneProps {
  rpc: RpcClient;
  noteId: number | null;
  onSaved: () => void;
  /** Shown above the form (the phone layout's Back button). */
  header?: ComponentChildren;
}

export function EditorPane({ rpc, noteId, onSaved, header }: EditorPaneProps) {
  const store = useMemo(() => createEditorStore(rpc), [rpc]);
  useEffect(
    () => () => {
      store.dispose();
    },
    [store],
  );
  useEffect(() => {
    if (noteId !== null) void store.loadEdit(noteId);
  }, [store, noteId]);

  const save = async (): Promise<void> => {
    try {
      const result = await store.save();
      if (!result) return;
      if (result.warnings.length > 0) toastStore().push({ kind: 'info', messageKey: 'editor.clozeLost' });
      else if (result.changed) toastStore().push({ kind: 'info', messageKey: 'browse.noteSaved' });
      onSaved();
    } catch (error) {
      toastStore().reportError(error);
    }
  };

  const status = store.status.value;
  return (
    <aside class="browse-pane" aria-label={t('browse.note')}>
      {header}
      {noteId === null ? (
        <p class="browse-pane__empty">{t('browse.noNote')}</p>
      ) : status === 'loading' ? (
        <p role="status">{t('common.loading')}</p>
      ) : status !== 'ready' ? (
        <p role="alert">{t(status === 'notFound' ? 'editor.notFound' : 'editor.loadError')}</p>
      ) : (
        <NoteEditor store={store} mode="edit" onSubmit={() => void save()} />
      )}
    </aside>
  );
}
