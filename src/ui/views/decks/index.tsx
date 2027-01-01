// SCR-001 deck list (FR-025…FR-028, §10.6): the deck tree with counts, collapse state, create,
// rename and delete; the welcome card for a collection without cards.
import { useSignal } from '@preact/signals';
import { useContext, useEffect, useMemo } from 'preact/hooks';
import { RpcContext } from '../../app/RpcContext';
import { GoalLine } from '../../components/motivation/GoalLine';
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';
import { createDeckTreeStore, type DeckNode, type DeckTreeStore } from '../../state/deckTreeStore';
import { motivationStore } from '../../state/motivationStore';
import type { RpcClient } from '../../state/rpcClient';
import { toastStore } from '../../state/toastStore';
import { Counts } from './Counts';
import { DeleteDialog, NameDialog } from './dialogs';
import './decks.css';

type DialogState = { kind: 'create' } | { kind: 'rename'; node: DeckNode } | { kind: 'delete'; node: DeckNode } | null;

interface RowProps {
  node: DeckNode;
  depth: number;
  store: DeckTreeStore;
  openDialog: (state: DialogState) => void;
}

function DeckMenu({ node, openDialog }: { node: DeckNode; openDialog: (state: DialogState) => void }) {
  const open = useSignal(false);
  const menuId = `deck-menu-${String(node.id)}`;
  const choose = (state: DialogState): void => {
    open.value = false;
    openDialog(state);
  };
  const closeOnEscape = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') open.value = false;
  };
  return (
    <div class="deck-menu">
      <button
        type="button"
        class="icon-button"
        aria-haspopup="menu"
        aria-expanded={open.value}
        aria-controls={menuId}
        aria-label={t('decks.options', { name: node.name })}
        onKeyDown={closeOnEscape}
        onClick={() => {
          open.value = !open.value;
        }}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open.value && (
        <div id={menuId} class="deck-menu__list" role="menu" tabIndex={-1} onKeyDown={closeOnEscape}>
          <button
            type="button"
            role="menuitem"
            class="deck-menu__item"
            onClick={() => {
              choose({ kind: 'rename', node });
            }}
          >
            {t('decks.rename')}
          </button>
          <button
            type="button"
            role="menuitem"
            class="deck-menu__item"
            onClick={() => {
              choose({ kind: 'delete', node });
            }}
          >
            {t('decks.delete')}
          </button>
        </div>
      )}
    </div>
  );
}

function DeckRow({ node, depth, store, openDialog }: RowProps) {
  const hasChildren = node.children.length > 0;
  const expanded = hasChildren && !node.collapsed;
  return (
    <li class="deck-tree__item">
      <div class="deck-row" style={{ '--depth': String(depth) }}>
        {hasChildren ? (
          <button
            type="button"
            class="icon-button deck-row__toggle"
            aria-expanded={expanded}
            aria-label={t(expanded ? 'decks.collapse' : 'decks.expand', { name: node.name })}
            onClick={() => {
              store.toggleCollapsed(node.id).catch((error: unknown) => {
                toastStore().reportError(error);
              });
            }}
          >
            <span aria-hidden="true" class={`chevron${expanded ? ' chevron--open' : ''}`} />
          </button>
        ) : (
          <span class="deck-row__spacer" aria-hidden="true" />
        )}
        <Link class="deck-row__name" to={{ name: 'deck', params: { id: String(node.id) } }}>
          {node.label}
        </Link>
        {node.dyn === 1 && <span class="deck-row__tag">{t('decks.filtered')}</span>}
        <Counts counts={node.counts} />
        <DeckMenu node={node} openDialog={openDialog} />
      </div>
      {expanded && (
        <ul class="deck-tree__children">
          {node.children.map((child) => (
            <DeckRow key={child.id} node={child} depth={depth + 1} store={store} openDialog={openDialog} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Welcome({ onCreate }: { onCreate: () => void }) {
  return (
    <section class="welcome" aria-labelledby="welcome-title">
      <img class="welcome__art" src={`${import.meta.env.BASE_URL}icons/welcome.svg`} alt="" width="320" height="160" />
      <h3 id="welcome-title" class="welcome__title">
        {t('decks.welcomeTitle')}
      </h3>
      <p>{t('decks.welcomeText')}</p>
      <div class="welcome__actions">
        <Link class="button button--primary" to={{ name: 'import' }}>
          {t('decks.welcomeImport')}
        </Link>
        <Link class="button" to={{ name: 'import', query: { kind: 'backup' } }}>
          {t('decks.welcomeRestore')}
        </Link>
        <button type="button" class="button" onClick={onCreate}>
          {t('decks.welcomeCreate')}
        </button>
      </div>
    </section>
  );
}

/** Without an RPC client (frame component tests) only the heading renders. */
export default function DecksView() {
  const rpc = useContext(RpcContext);
  if (!rpc) {
    return (
      <section class="view decks" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.decks')}</h2>
      </section>
    );
  }
  return <DeckList rpc={rpc} />;
}

function DeckList({ rpc }: { rpc: RpcClient }) {
  const store = useMemo(() => createDeckTreeStore(rpc), [rpc]);
  const dialog = useSignal<DialogState>(null);

  useEffect(() => {
    void store.load();
    void motivationStore().refresh(rpc);
  }, [store, rpc]);

  const openDialog = (state: DialogState): void => {
    dialog.value = state;
  };
  const closeDialog = (): void => {
    dialog.value = null;
  };
  const nodes = store.nodes.value;
  const current = dialog.value;

  return (
    <section class="view decks" aria-labelledby="view-title">
      <div class="view__header">
        <h2 id="view-title">{t('views.decks')}</h2>
        <button
          type="button"
          class="button button--primary"
          onClick={() => {
            openDialog({ kind: 'create' });
          }}
        >
          {t('decks.create')}
        </button>
      </div>

      {store.status.value === 'loading' && nodes === undefined && (
        <p role="status" class="decks__status">
          {t('decks.loading')}
        </p>
      )}

      {store.status.value === 'error' && (
        <div class="decks__error" role="alert">
          <p>{t('decks.loadError')}</p>
          <button type="button" class="button" onClick={() => void store.load()}>
            {t('decks.retry')}
          </button>
        </div>
      )}

      {store.empty.value && (
        <Welcome
          onCreate={() => {
            openDialog({ kind: 'create' });
          }}
        />
      )}

      {nodes && !store.empty.value && <GoalLine store={motivationStore()} />}

      {nodes && (
        <ul class="deck-tree" aria-label={t('views.decks')}>
          {nodes.map((node) => (
            <DeckRow key={node.id} node={node} depth={0} store={store} openDialog={openDialog} />
          ))}
        </ul>
      )}

      {current?.kind === 'create' && (
        <NameDialog title={t('decks.createTitle')} submit={(name) => store.create(name)} onClose={closeDialog} />
      )}
      {current?.kind === 'rename' && (
        <NameDialog
          title={t('decks.renameTitle')}
          initial={current.node.name}
          submit={(name) => store.rename(current.node.id, name)}
          onClose={closeDialog}
        />
      )}
      {current?.kind === 'delete' && (
        <DeleteDialog
          deck={current.node}
          info={(id) => store.deletionInfo(id)}
          remove={(id) => store.remove(id)}
          onClose={closeDialog}
        />
      )}
    </section>
  );
}
