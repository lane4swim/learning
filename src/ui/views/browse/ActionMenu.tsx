// Browser action menu (FR-099): the bulk actions on the selection and the extras of IU-047. Actions
// with arguments open a dialog (deck, tags, flag, delete confirmation); the others run at once.
// The menu follows the ARIA menu button pattern (arrow keys, Home/End, Escape).
import { useSignal } from '@preact/signals';
import { useEffect, useId, useLayoutEffect, useRef } from 'preact/hooks';
import { t } from '../../i18n';
import type { BrowserStore } from '../../state/browserStore';
import type { RpcClient } from '../../state/rpcClient';
import type { DeckNode } from '../../../worker/services/decks';
import { Dialog } from '../decks/Dialog';
import type { BrowserExtra } from './extras';

export type BuiltinDialog = 'setDeck' | 'addTags' | 'removeTags' | 'flag' | 'delete';

interface MenuItem {
  id: string;
  label: string;
  disabled: boolean;
  run: () => void;
}

export interface ActionMenuProps {
  store: BrowserStore;
  extras: readonly BrowserExtra[];
  onDialog: (dialog: BuiltinDialog) => void;
  onExtra: (extra: BrowserExtra) => void;
  onRun: (action: string) => void;
}

export function ActionMenu({ store, extras, onDialog, onExtra, onRun }: ActionMenuProps) {
  const ids = useId();
  const open = useSignal(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const none = store.selectedCount.value === 0 || store.busy.value;
  const noActive = store.active.value === null;

  const items: MenuItem[] = [
    {
      id: 'setDeck',
      label: t('browse.actionSetDeck'),
      disabled: none,
      run: () => {
        onDialog('setDeck');
      },
    },
    {
      id: 'addTags',
      label: t('browse.actionAddTags'),
      disabled: none,
      run: () => {
        onDialog('addTags');
      },
    },
    {
      id: 'removeTags',
      label: t('browse.actionRemoveTags'),
      disabled: none,
      run: () => {
        onDialog('removeTags');
      },
    },
    {
      id: 'suspend',
      label: t('browse.actionSuspend'),
      disabled: none,
      run: () => {
        onRun('suspend');
      },
    },
    {
      id: 'unsuspend',
      label: t('browse.actionUnsuspend'),
      disabled: none,
      run: () => {
        onRun('unsuspend');
      },
    },
    {
      id: 'bury',
      label: t('browse.actionBury'),
      disabled: none,
      run: () => {
        onRun('bury');
      },
    },
    {
      id: 'unbury',
      label: t('browse.actionUnbury'),
      disabled: none,
      run: () => {
        onRun('unbury');
      },
    },
    {
      id: 'flag',
      label: t('browse.actionFlag'),
      disabled: none,
      run: () => {
        onDialog('flag');
      },
    },
    ...extras.map((extra) => ({
      id: extra.id,
      label: t(extra.labelKey),
      disabled: extra.needs === 'selection' ? none : extra.needs === 'active' ? noActive : false,
      run: () => {
        onExtra(extra);
      },
    })),
    {
      id: 'delete',
      label: t('browse.actionDelete'),
      disabled: none,
      run: () => {
        onDialog('delete');
      },
    },
  ];

  const focusItem = (index: number): void => {
    const buttons = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    const enabled = buttons.filter((b) => !b.disabled);
    if (enabled.length === 0) return;
    const at = ((index % enabled.length) + enabled.length) % enabled.length;
    enabled[at]?.focus();
  };

  useLayoutEffect(() => {
    if (open.value) focusItem(0);
  }, [open.value]);

  // Close on a click outside.
  useEffect(() => {
    if (!open.value) return undefined;
    const onDown = (event: PointerEvent): void => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) open.value = false;
    };
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open.value]);

  const onMenuKey = (event: KeyboardEvent): void => {
    const buttons = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const keys: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: buttons.length - 1 };
    if (event.key in keys) {
      event.preventDefault();
      focusItem(keys[event.key] ?? 0);
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      event.stopPropagation();
      open.value = false;
      button.current?.focus();
    }
  };

  return (
    <div class="browse-menu">
      <button
        ref={button}
        type="button"
        class="button"
        aria-haspopup="menu"
        aria-expanded={open.value ? 'true' : 'false'}
        aria-controls={`${ids}-menu`}
        onClick={() => (open.value = !open.value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            open.value = true;
          }
        }}
      >
        {t('browse.actions')}
      </button>
      {open.value && (
        <ul
          ref={menu}
          id={`${ids}-menu`}
          class="browse-menu__list"
          role="menu"
          aria-label={t('browse.actions')}
          onKeyDown={onMenuKey}
        >
          {items.map((item) => (
            <li key={item.id} role="none">
              <button
                type="button"
                role="menuitem"
                class="browse-menu__item"
                tabIndex={-1}
                disabled={item.disabled}
                onClick={() => {
                  open.value = false;
                  item.run();
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface DialogProps {
  store: BrowserStore;
  rpc: RpcClient;
  onClose: () => void;
  onRun: (action: string, args?: unknown) => void;
}

function flattenDecks(nodes: readonly DeckNode[], depth = 0): Array<{ id: number; name: string; depth: number }> {
  return nodes.flatMap((node) =>
    node.dyn === 1 ? [] : [{ id: node.id, name: node.name, depth }, ...flattenDecks(node.children, depth + 1)],
  );
}

function Actions({ onClose, label, disabled }: { onClose: () => void; label: string; disabled?: boolean }) {
  return (
    <div class="dialog__actions">
      <button type="button" class="button" onClick={onClose}>
        {t('browse.cancel')}
      </button>
      <button type="submit" class="button button--primary" disabled={disabled}>
        {label}
      </button>
    </div>
  );
}

export function SetDeckDialog({ store, rpc, onClose, onRun }: DialogProps) {
  const ids = useId();
  const decks = useSignal<Array<{ id: number; name: string; depth: number }> | null>(null);
  const chosen = useSignal('');
  useEffect(() => {
    void rpc.call<DeckNode[]>('decks.tree').then((tree) => {
      decks.value = flattenDecks(tree);
      chosen.value = String(decks.value[0]?.id ?? '');
    });
  }, [rpc]);
  return (
    <Dialog title={t('browse.setDeckTitle')} onClose={onClose}>
      <form
        class="browse-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          if (chosen.value === '') return;
          onClose();
          onRun('setDeck', { deckId: Number(chosen.value) });
        }}
      >
        <p class="dialog__text">{t('browse.selectedCount', { count: store.selectedCount.value })}</p>
        <div class="field">
          <label class="field__label" for={`${ids}-deck`}>
            {t('browse.deck')}
          </label>
          <select
            id={`${ids}-deck`}
            class="field__input"
            value={chosen.value}
            onChange={(event) => {
              chosen.value = event.currentTarget.value;
            }}
          >
            {decks.value?.map((deck) => (
              <option key={deck.id} value={String(deck.id)}>
                {deck.name}
              </option>
            ))}
          </select>
        </div>
        <Actions onClose={onClose} label={t('browse.move')} disabled={chosen.value === ''} />
      </form>
    </Dialog>
  );
}

export function TagsDialog({ store, onClose, onRun, remove }: DialogProps & { remove: boolean }) {
  const ids = useId();
  const text = useSignal('');
  const valid = text.value.trim() !== '';
  const title = t(remove ? 'browse.removeTagsTitle' : 'browse.addTagsTitle');
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        class="browse-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          onClose();
          onRun(remove ? 'removeTags' : 'addTags', { tags: text.value });
        }}
      >
        <p class="dialog__text">{t('browse.selectedCount', { count: store.selectedCount.value })}</p>
        <div class="field">
          <label class="field__label" for={`${ids}-tags`}>
            {t('browse.tagsLabel')}
          </label>
          <input
            id={`${ids}-tags`}
            class="field__input"
            type="text"
            value={text.value}
            autoComplete="off"
            autoCapitalize="off"
            spellcheck={false}
            aria-describedby={`${ids}-hint`}
            onInput={(event) => {
              text.value = event.currentTarget.value;
            }}
          />
          <span id={`${ids}-hint`} class="field__hint">
            {t('browse.tagsHint')}
          </span>
        </div>
        <Actions onClose={onClose} label={title} disabled={!valid} />
      </form>
    </Dialog>
  );
}

export function FlagDialog({ store, onClose, onRun }: DialogProps) {
  const flag = useSignal(1);
  return (
    <Dialog title={t('browse.flagTitle')} onClose={onClose}>
      <form
        class="browse-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          onClose();
          onRun('flag', { flag: flag.value });
        }}
      >
        <p class="dialog__text">{t('browse.selectedCount', { count: store.selectedCount.value })}</p>
        <fieldset class="browse-dialog__flags">
          <legend>{t('browse.flagLegend')}</legend>
          {[1, 2, 3, 4, 5, 6, 7, 0].map((value) => (
            <label key={value} class="browse-dialog__check">
              <input
                type="radio"
                name="browse-flag"
                checked={flag.value === value}
                onChange={() => (flag.value = value)}
              />
              <span>{t(value === 0 ? 'browse.flagNone' : `browse.flag.${String(value)}`)}</span>
            </label>
          ))}
        </fieldset>
        <Actions onClose={onClose} label={t('browse.apply')} />
      </form>
    </Dialog>
  );
}

export function DeleteDialog({ store, onClose, onRun }: DialogProps) {
  return (
    <Dialog title={t('browse.deleteTitle')} onClose={onClose}>
      <form
        class="browse-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          onClose();
          onRun('delete');
        }}
      >
        <p class="dialog__text">
          {t(store.mode.value === 'notes' ? 'browse.deleteNotes' : 'browse.deleteCards', {
            count: store.selectedCount.value,
          })}
        </p>
        <div class="dialog__actions">
          <button type="button" class="button" onClick={onClose}>
            {t('browse.cancel')}
          </button>
          <button type="submit" class="button button--danger">
            {t('browse.delete')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
