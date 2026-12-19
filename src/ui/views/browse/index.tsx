// SCR-005 Browser (FR-096…FR-104, §10.7): search with Anki syntax (also from ?q=), card or note
// mode, a virtual result table with sortable columns, the sidebar, bulk actions and the editor
// pane. ≥ 1024 px: sidebar, table and pane; 640–1023 px: table and pane, the sidebar as a panel;
// < 640 px: the list, and the note as its own view (list → detail).
import { useSignal } from '@preact/signals';
import { useContext, useEffect, useId, useMemo, useRef } from 'preact/hooks';
import { RpcContext } from '../../app/RpcContext';
import { VirtualTable } from '../../components/virtualTable/VirtualTable';
import { t } from '../../i18n';
import type { ViewProps } from '../../routes';
import { createBrowserStore, type BrowserMode, type BrowserStore } from '../../state/browserStore';
import type { Route } from '../../state/routeStore';
import type { RpcClient } from '../../state/rpcClient';
import { toastStore } from '../../state/toastStore';
import { ActionMenu, DeleteDialog, FlagDialog, SetDeckDialog, TagsDialog, type BuiltinDialog } from './ActionMenu';
import { columnsFor, isSortColumn } from './columns';
import { EditorPane } from './EditorPane';
import { EXTRAS, type BrowserExtra } from './extras';
import { Sidebar } from './Sidebar';
import '../decks/decks.css';
import './browse.css';

const ROW_HEIGHT = 44;
const PHONE = '(max-width: 639px)';

type DialogState = { kind: 'builtin'; dialog: BuiltinDialog } | { kind: 'extra'; extra: BrowserExtra } | null;

export default function BrowseView({ route }: ViewProps) {
  const rpc = useContext(RpcContext);
  if (!rpc) {
    return (
      <section class="view browse" aria-labelledby="view-title">
        <h2 id="view-title">{t('views.browse')}</h2>
      </section>
    );
  }
  return <BrowseScreen rpc={rpc} route={route} />;
}

function usePhone() {
  const phone = useSignal(typeof matchMedia === 'function' && matchMedia(PHONE).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined;
    const query = matchMedia(PHONE);
    const onChange = (): void => {
      phone.value = query.matches;
    };
    query.addEventListener('change', onChange);
    return () => {
      query.removeEventListener('change', onChange);
    };
  }, []);
  return phone.value;
}

function report(error: unknown): void {
  toastStore().reportError(error);
}

function BrowseScreen({ rpc, route }: { rpc: RpcClient; route: Route }) {
  const ids = useId();
  const store = useMemo(() => createBrowserStore(rpc), [rpc]);
  const phone = usePhone();
  const input = useSignal(route.query.q ?? '');
  const filtersOpen = useSignal(false);
  const detail = useSignal(false);
  const dialog = useSignal<DialogState>(null);
  const opened = useRef<string | null>(null);

  useEffect(
    () => () => {
      store.dispose();
    },
    [store],
  );

  // ?q= drives the search: on entry and when another screen links here.
  const q = route.query.q ?? '';
  useEffect(() => {
    if (store.status.value !== 'idle' && q === store.query.value) return;
    input.value = q;
    store.search(q).catch(report);
  }, [store, q]);

  // Extras that open from the address (IU-047: browse?q=cid:N&info=1), once per address.
  const routeKey = JSON.stringify(route.query);
  const status = store.status.value;
  useEffect(() => {
    if (status !== 'ready' || opened.current === routeKey) return;
    opened.current = routeKey;
    const extra = EXTRAS.find((candidate) => candidate.opensFor?.(route));
    if (extra) {
      if (store.rowCount.value > 0 && store.active.value === null) store.activate(0, { shift: false, toggle: false });
      dialog.value = { kind: 'extra', extra };
    }
  }, [status, routeKey]);

  const search = (query: string): void => {
    input.value = query;
    filtersOpen.value = false;
    detail.value = false;
    store.search(query).catch(report);
  };

  const runBulk = async (action: string, args?: unknown): Promise<number> => {
    try {
      return await store.bulk(action, args);
    } catch (error) {
      report(error);
      return 0;
    }
  };

  const undo = async (): Promise<void> => {
    try {
      await rpc.call('undo');
      toastStore().push({ kind: 'info', messageKey: 'browse.undone' });
      await store.refresh();
    } catch (error) {
      report(error);
    }
  };

  const problem = store.problem.value;
  const mode = store.mode.value;
  const total = store.total.value;
  const count = store.selectedCount.value;
  const outcome = store.lastOutcome.value;
  const sort = store.sort.value;
  const columns = columnsFor(mode, store.today.value);
  const showPane = !phone || detail.value;
  const closeDialog = (): void => {
    dialog.value = null;
  };
  const current = dialog.value;
  const dialogProps = {
    store,
    rpc,
    onClose: closeDialog,
    onRun: (action: string, args?: unknown) => void runBulk(action, args),
  };

  return (
    <section class="view browse" aria-labelledby="view-title">
      <h2 id="view-title">{t('views.browse')}</h2>
      <form
        class="browse-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          search(input.value);
        }}
      >
        <label class="field__label" for={`${ids}-q`}>
          {t('browse.search')}
        </label>
        <div class="browse-search__row">
          <input
            id={`${ids}-q`}
            class="field__input browse-search__input"
            type="search"
            value={input.value}
            autoComplete="off"
            autoCapitalize="off"
            spellcheck={false}
            aria-invalid={problem ? 'true' : undefined}
            aria-describedby={problem ? `${ids}-problem` : undefined}
            onInput={(event) => {
              input.value = event.currentTarget.value;
            }}
          />
          <button type="submit" class="button button--primary">
            {t('browse.searchButton')}
          </button>
        </div>
      </form>
      {problem && (
        <p id={`${ids}-problem`} class="browse-problem" role="alert">
          {problem.position === null
            ? t('browse.searchError', { message: problem.message })
            : t('browse.syntaxError', { message: problem.message, position: problem.position + 1 })}
        </p>
      )}

      <div class="browse-toolbar">
        <button
          type="button"
          class="button browse-toolbar__filters"
          aria-expanded={filtersOpen.value ? 'true' : 'false'}
          aria-controls={`${ids}-filters`}
          onClick={() => (filtersOpen.value = !filtersOpen.value)}
        >
          {t('browse.filters')}
        </button>
        <fieldset class="browse-toolbar__mode" role="radiogroup">
          <legend class="visually-hidden">{t('browse.show')}</legend>
          {(['cards', 'notes'] as const).map((value: BrowserMode) => (
            <label key={value} class="browse-toolbar__radio">
              <input
                type="radio"
                name={`${ids}-mode`}
                checked={mode === value}
                onChange={() => {
                  detail.value = false;
                  store.setMode(value).catch(report);
                }}
              />
              <span>{t(value === 'cards' ? 'browse.modeCards' : 'browse.modeNotes')}</span>
            </label>
          ))}
        </fieldset>
        <p class="browse-toolbar__count" role="status">
          <span>
            {total === null
              ? status === 'loading'
                ? t('browse.searching')
                : t('browse.counting')
              : t(mode === 'cards' ? 'browse.cardCount' : 'browse.noteCount', { count: total })}
          </span>
          {count > 0 && <span class="browse-toolbar__selected">{t('browse.selected', { count })}</span>}
        </p>
        <div class="browse-toolbar__actions">
          <button
            type="button"
            class="button"
            disabled={store.rowCount.value === 0}
            onClick={() => {
              store.selectAll();
            }}
          >
            {t('browse.selectAll')}
          </button>
          <ActionMenu
            store={store}
            extras={EXTRAS}
            onDialog={(name) => (dialog.value = { kind: 'builtin', dialog: name })}
            onExtra={(extra) => (dialog.value = { kind: 'extra', extra })}
            onRun={(action) => void runBulk(action)}
          />
        </div>
      </div>
      <div class="browse-outcome">
        <p role="status">
          {outcome
            ? t(outcome.mode === 'notes' ? 'browse.changedNotes' : 'browse.changedCards', { count: outcome.affected })
            : ''}
        </p>
        {outcome && outcome.affected > 0 && (
          <button type="button" class="button" onClick={() => void undo()}>
            {t('browse.undo')}
          </button>
        )}
      </div>

      <div
        class={`browse-layout${filtersOpen.value ? ' browse-layout--filters' : ''}${
          phone && detail.value ? ' browse-layout--detail' : ''
        }`}
      >
        <Sidebar rpc={rpc} id={`${ids}-filters`} onSearch={search} />
        <div class="browse-results">
          {status === 'ready' && store.rowCount.value === 0 ? (
            <p class="browse-results__empty">{t('browse.noResults')}</p>
          ) : null}
          <VirtualTable
            label={t('browse.results')}
            columns={columns}
            rowCount={store.rowCount.value}
            rowHeight={ROW_HEIGHT}
            row={(index) => store.rowAt(index)}
            rowKey={(index) => index}
            selected={(index) => store.isSelected(index)}
            selectionLabel={(index) => t('browse.selectRow', { n: index + 1 })}
            active={store.active.value}
            onRange={(start, end) => {
              store.ensureRange(start, end);
            }}
            onActivate={(index, gesture) => {
              store.activate(index, gesture);
              if (phone && !gesture.shift && !gesture.toggle) detail.value = true;
            }}
            onToggle={(index) => {
              store.toggle(index);
            }}
            onOpen={(index) => {
              store.activate(index, { shift: false, toggle: false });
              if (phone) detail.value = true;
            }}
            onSelectAll={() => {
              store.selectAll();
            }}
            sort={{ key: sort.column, desc: sort.desc }}
            onSort={(key) => {
              if (isSortColumn(key)) store.sortBy(key).catch(report);
            }}
            loadingText={t('browse.loadingRow')}
          />
        </div>
        {showPane && (
          <EditorPane
            rpc={rpc}
            noteId={store.activeNoteId.value}
            onSaved={() => void store.refresh().catch(report)}
            header={
              phone ? (
                <button type="button" class="button browse-pane__back" onClick={() => (detail.value = false)}>
                  {t('browse.backToResults')}
                </button>
              ) : undefined
            }
          />
        )}
      </div>

      {current?.kind === 'builtin' && current.dialog === 'setDeck' && <SetDeckDialog {...dialogProps} />}
      {current?.kind === 'builtin' && (current.dialog === 'addTags' || current.dialog === 'removeTags') && (
        <TagsDialog {...dialogProps} remove={current.dialog === 'removeTags'} />
      )}
      {current?.kind === 'builtin' && current.dialog === 'flag' && <FlagDialog {...dialogProps} />}
      {current?.kind === 'builtin' && current.dialog === 'delete' && <DeleteDialog {...dialogProps} />}
      {current?.kind === 'extra' && (
        <ExtraDialog extra={current.extra} rpc={rpc} store={store} route={route} bulk={runBulk} close={closeDialog} />
      )}
    </section>
  );
}

function ExtraDialog({
  extra,
  ...props
}: {
  extra: BrowserExtra;
  rpc: RpcClient;
  store: BrowserStore;
  route: Route;
  bulk: (action: string, args?: unknown) => Promise<number>;
  close: () => void;
}) {
  const Component = extra.Dialog;
  return <Component {...props} />;
}
