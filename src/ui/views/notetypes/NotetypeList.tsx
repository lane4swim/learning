// SCR-006 note types (FR-035, FR-036): every note type with its note count; add by cloning a stock
// or an existing type, rename, and delete with typed confirmation (§10.4).
import { useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import type { Notetype } from '../../../domain/model/types';
import { stockCollection } from '../../../domain/model/stock';
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';
import type { RpcClient } from '../../state/rpcClient';
import { routeStore } from '../../state/routeStore';
import { toastStore } from '../../state/toastStore';
import type { NotetypeSummary } from '../../../worker/services/notetypes';
import { Dialog } from '../decks/Dialog';

type DialogState =
  | { name: 'add' }
  | { name: 'rename'; notetype: NotetypeSummary }
  | { name: 'delete'; notetype: NotetypeSummary }
  | null;

const STOCK_NAMES = stockCollection({ nowMs: 0, timezoneOffset: 0, notetypeIds: [1, 2, 3, 4, 5] }).notetypes.map(
  (nt) => nt.name,
);

export function NotetypeList({ rpc }: { rpc: RpcClient }) {
  const list = useSignal<readonly NotetypeSummary[] | null>(null);
  const failed = useSignal(false);
  const dialog = useSignal<DialogState>(null);

  const reload = async (): Promise<void> => {
    try {
      list.value = await rpc.call<NotetypeSummary[]>('notetypes.list', {});
      failed.value = false;
    } catch (error) {
      failed.value = true;
      toastStore().reportError(error);
    }
  };

  useEffect(() => {
    void reload();
  }, [rpc]);

  const close = (): void => {
    dialog.value = null;
  };
  const current = dialog.value;

  return (
    <section class="view notetypes" aria-labelledby="view-title">
      <h2 id="view-title">{t('views.notetypes')}</h2>
      <div class="notetypes__actions">
        <button type="button" class="button button--primary" onClick={() => (dialog.value = { name: 'add' })}>
          {t('notetypes.add')}
        </button>
      </div>
      {failed.value && !list.value ? (
        <p role="alert">{t('notetypes.loadError')}</p>
      ) : !list.value ? (
        <p role="status">{t('common.loading')}</p>
      ) : (
        <ul class="notetypes__list" aria-label={t('notetypes.list')}>
          {list.value.map((nt) => (
            <li key={nt.id} class="notetypes__item">
              <div class="notetypes__info">
                <Link class="notetypes__name" to={{ name: 'notetypes', params: { id: String(nt.id) } }}>
                  {nt.name}
                </Link>
                <span class="notetypes__count">{t('notetypes.notes', { count: nt.notes })}</span>
              </div>
              <div class="notetypes__item-actions">
                <Link
                  class="button"
                  to={{ name: 'notetypes', params: { id: String(nt.id) } }}
                  aria-label={t('notetypes.editLabel', { name: nt.name })}
                >
                  {t('notetypes.edit')}
                </Link>
                <button
                  type="button"
                  class="button"
                  aria-label={t('notetypes.renameLabel', { name: nt.name })}
                  onClick={() => (dialog.value = { name: 'rename', notetype: nt })}
                >
                  {t('notetypes.rename')}
                </button>
                <button
                  type="button"
                  class="button"
                  aria-label={t('notetypes.deleteLabel', { name: nt.name })}
                  onClick={() => (dialog.value = { name: 'delete', notetype: nt })}
                >
                  {t('notetypes.delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {current?.name === 'add' && <AddDialog rpc={rpc} existing={list.value ?? []} onClose={close} />}
      {current?.name === 'rename' && (
        <RenameDialog rpc={rpc} notetype={current.notetype} onClose={close} onDone={() => void reload()} />
      )}
      {current?.name === 'delete' && (
        <DeleteDialog rpc={rpc} notetype={current.notetype} onClose={close} onDone={() => void reload()} />
      )}
    </section>
  );
}

function AddDialog({
  rpc,
  existing,
  onClose,
}: {
  rpc: RpcClient;
  existing: readonly NotetypeSummary[];
  onClose: () => void;
}) {
  const source = useSignal(`stock:${STOCK_NAMES[0] ?? 'Basic'}`);
  const name = useSignal('');
  const busy = useSignal(false);

  const onSubmit = async (event: Event): Promise<void> => {
    event.preventDefault();
    if (busy.value) return;
    busy.value = true;
    const [kind, value = ''] = source.value.split(/:(.*)/su);
    const params: Record<string, unknown> = kind === 'stock' ? { stock: value } : { notetypeId: Number(value) };
    if (name.value.trim() !== '') params.name = name.value.trim();
    try {
      const created = await rpc.call<Notetype>('notetypes.clone', params);
      onClose();
      routeStore().navigate({ name: 'notetypes', params: { id: String(created.id) } });
    } catch (error) {
      toastStore().reportError(error);
      busy.value = false;
    }
  };

  return (
    <Dialog title={t('notetypes.addTitle')} onClose={onClose}>
      <form class="dialog__form" onSubmit={(event) => void onSubmit(event)}>
        <label class="field">
          <span class="field__label">{t('notetypes.basedOn')}</span>
          <select
            class="field__input"
            value={source.value}
            onChange={(event) => {
              source.value = event.currentTarget.value;
            }}
          >
            {STOCK_NAMES.map((stock) => (
              <option key={`stock:${stock}`} value={`stock:${stock}`}>
                {t('notetypes.stockOption', { name: stock })}
              </option>
            ))}
            {existing.map((nt) => (
              <option key={nt.id} value={`existing:${String(nt.id)}`}>
                {t('notetypes.cloneOption', { name: nt.name })}
              </option>
            ))}
          </select>
        </label>
        <div class="field">
          <label class="field__label" for="notetype-add-name">
            {t('notetypes.name')}
          </label>
          <input
            id="notetype-add-name"
            class="field__input"
            type="text"
            value={name.value}
            autoComplete="off"
            aria-describedby="notetype-name-hint"
            onInput={(event) => {
              name.value = event.currentTarget.value;
            }}
          />
          <span id="notetype-name-hint" class="field__hint">
            {t('notetypes.nameHint')}
          </span>
        </div>
        <div class="dialog__actions">
          <button type="button" class="button" onClick={onClose}>
            {t('notetypes.cancel')}
          </button>
          <button type="submit" class="button button--primary" disabled={busy.value}>
            {t('notetypes.create')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

interface ItemDialogProps {
  rpc: RpcClient;
  notetype: NotetypeSummary;
  onClose: () => void;
  onDone: () => void;
}

function RenameDialog({ rpc, notetype, onClose, onDone }: ItemDialogProps) {
  const name = useSignal(notetype.name);
  const busy = useSignal(false);
  const valid = name.value.trim() !== '';

  const onSubmit = async (event: Event): Promise<void> => {
    event.preventDefault();
    if (!valid || busy.value) return;
    busy.value = true;
    try {
      const stored = await rpc.call<Notetype>('notetypes.get', { notetypeId: notetype.id });
      await rpc.call('notetypes.save', { notetype: { ...stored, name: name.value.trim() } });
      toastStore().push({ kind: 'info', messageKey: 'notetypes.renamed' });
      onClose();
      onDone();
    } catch (error) {
      toastStore().reportError(error);
      busy.value = false;
    }
  };

  return (
    <Dialog title={t('notetypes.renameTitle')} onClose={onClose}>
      <form class="dialog__form" onSubmit={(event) => void onSubmit(event)}>
        <label class="field">
          <span class="field__label">{t('notetypes.name')}</span>
          <input
            class="field__input"
            type="text"
            value={name.value}
            autoComplete="off"
            onInput={(event) => {
              name.value = event.currentTarget.value;
            }}
          />
        </label>
        <div class="dialog__actions">
          <button type="button" class="button" onClick={onClose}>
            {t('notetypes.cancel')}
          </button>
          <button type="submit" class="button button--primary" disabled={!valid || busy.value}>
            {t('notetypes.rename')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteDialog({ rpc, notetype, onClose, onDone }: ItemDialogProps) {
  const typed = useSignal('');
  const busy = useSignal(false);
  const confirmed = typed.value.trim() === notetype.name;
  const inputId = useMemo(() => `notetype-delete-${String(notetype.id)}`, [notetype.id]);

  const onConfirm = async (): Promise<void> => {
    if (!confirmed || busy.value) return;
    busy.value = true;
    try {
      await rpc.call('notetypes.delete', { notetypeId: notetype.id });
      toastStore().push({ kind: 'info', messageKey: 'notetypes.deleted' });
      onClose();
      onDone();
    } catch (error) {
      toastStore().reportError(error);
      busy.value = false;
    }
  };

  return (
    <Dialog title={t('notetypes.deleteTitle')} onClose={onClose}>
      <p class="dialog__text">{t('notetypes.deleteQuestion', { name: notetype.name, count: notetype.notes })}</p>
      <div class="field">
        <label class="field__label" for={inputId}>
          {t('notetypes.deleteConfirmLabel', { name: notetype.name })}
        </label>
        <input
          id={inputId}
          class="field__input"
          type="text"
          value={typed.value}
          autoComplete="off"
          autoCapitalize="off"
          spellcheck={false}
          onInput={(event) => {
            typed.value = event.currentTarget.value;
          }}
        />
      </div>
      <div class="dialog__actions">
        <button type="button" class="button" onClick={onClose}>
          {t('notetypes.cancel')}
        </button>
        <button
          type="button"
          class="button button--danger"
          disabled={!confirmed || busy.value}
          onClick={() => void onConfirm()}
        >
          {t('notetypes.delete')}
        </button>
      </div>
    </Dialog>
  );
}
