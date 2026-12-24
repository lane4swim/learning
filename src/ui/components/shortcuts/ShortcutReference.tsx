// Keyboard shortcut reference (SCR-013, FR-074, §10.9): the keys the app implements for the
// review screen, the Browser and the note editor. Opens with `?` anywhere outside a text field
// (and from Settings with openShortcuts()); a modal dialog that Escape closes.
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { t } from '../../i18n';
import { Dialog } from '../../views/decks/Dialog';
import './shortcuts.css';

const open = signal(false);

export function openShortcuts(): void {
  open.value = true;
}

export function closeShortcuts(): void {
  open.value = false;
}

interface Shortcut {
  keys: string;
  /** settings.shortcuts.<action> */
  action: string;
}

const GROUPS: ReadonlyArray<{ title: string; items: readonly Shortcut[] }> = [
  {
    title: 'review',
    items: [
      { keys: 'Space / Enter', action: 'reveal' },
      { keys: '1 2 3 4', action: 'rate' },
      { keys: '−', action: 'buryCard' },
      { keys: '=', action: 'buryNote' },
      { keys: '@', action: 'suspendCard' },
      { keys: '!', action: 'suspendNote' },
      { keys: 'Ctrl+1…7 / Alt+1…7', action: 'flag' },
      { keys: 'E', action: 'edit' },
      { keys: 'I', action: 'info' },
      { keys: 'Ctrl+Z / ⌘Z', action: 'undo' },
      { keys: 'Esc', action: 'back' },
    ],
  },
  {
    title: 'browser',
    items: [
      { keys: '↑ ↓', action: 'move' },
      { keys: 'Page Up / Page Down', action: 'page' },
      { keys: 'Home / End', action: 'ends' },
      { keys: 'Shift+↑ ↓', action: 'extend' },
      { keys: 'Space', action: 'toggle' },
      { keys: 'Enter', action: 'open' },
      { keys: 'Ctrl+A / ⌘A', action: 'selectAll' },
    ],
  },
  {
    title: 'editor',
    items: [
      { keys: 'Ctrl+B / ⌘B', action: 'bold' },
      { keys: 'Ctrl+I / ⌘I', action: 'italic' },
      { keys: 'Ctrl+U / ⌘U', action: 'underline' },
      { keys: 'Ctrl+Shift+C / ⌘⇧C', action: 'cloze' },
      { keys: 'Ctrl+Alt+Shift+C / ⌘⌥⇧C', action: 'clozeSame' },
      { keys: 'Ctrl+Shift+X / ⌘⇧X', action: 'source' },
      { keys: 'Ctrl+Enter / ⌘Enter', action: 'save' },
      { keys: 'Ctrl+Shift+P / ⌘⇧P', action: 'preview' },
    ],
  },
  { title: 'general', items: [{ keys: '?', action: 'help' }] },
];

/** True when `?` belongs to what the user is typing. */
function isTyping(event: KeyboardEvent): boolean {
  const target = (event.composedPath()[0] ?? event.target) as Element | null;
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.isContentEditable ||
    target.getAttribute('contenteditable') === 'true' ||
    target.getAttribute('contenteditable') === ''
  )
    return true;
  return (
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
  );
}

export function ShortcutReference() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if (isTyping(event)) return;
      event.preventDefault();
      openShortcuts();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  if (!open.value) return null;
  return (
    <Dialog title={t('settings.shortcuts.title')} onClose={closeShortcuts}>
      <div class="shortcuts">
        {GROUPS.map((group) => (
          <section key={group.title} class="shortcuts__group" aria-labelledby={`shortcuts-${group.title}`}>
            <h4 id={`shortcuts-${group.title}`}>{t(`settings.shortcuts.${group.title}`)}</h4>
            <dl class="shortcuts__list">
              {group.items.map((item) => (
                <div key={item.action} class="shortcuts__item">
                  <dt>
                    <kbd>{item.keys}</kbd>
                  </dt>
                  <dd>{t(`settings.shortcuts.${item.action}`)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div class="dialog__actions">
        <button type="button" class="button" onClick={closeShortcuts}>
          {t('settings.close')}
        </button>
      </div>
    </Dialog>
  );
}
