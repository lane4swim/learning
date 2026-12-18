// Top-level navigation (§10.1): Decks · Add · Browse · Stats · More. A bottom bar on phones and a
// left rail on wider screens (CSS); a labelled landmark; More is a disclosure with the other screens.
import { useSignal, useSignalEffect } from '@preact/signals';
import { useRef } from 'preact/hooks';
import { t } from '../../i18n';
import { routeStore, type RouteName, type RouteTarget } from '../../state/routeStore';
import { NavIcon } from './icons';
import { Link } from './Link';
import './nav.css';

const MAIN: ReadonlyArray<{ name: RouteTarget['name']; label: string; icon: 'decks' | 'add' | 'browse' | 'stats' }> = [
  { name: 'decks', label: 'nav.decks', icon: 'decks' },
  { name: 'add', label: 'nav.add', icon: 'add' },
  { name: 'browse', label: 'nav.browse', icon: 'browse' },
  { name: 'stats', label: 'nav.stats', icon: 'stats' },
];

/** "More" in §10.1: Note types, Import/Export, Backups, Settings, Help, About (SCR-018). */
const MORE: ReadonlyArray<{ name: RouteTarget['name']; label: string }> = [
  { name: 'notetypes', label: 'nav.noteTypes' },
  { name: 'import', label: 'nav.import' },
  { name: 'export', label: 'nav.export' },
  { name: 'backups', label: 'nav.backups' },
  { name: 'settings', label: 'nav.settings' },
  { name: 'help', label: 'nav.help' },
  { name: 'about', label: 'nav.about' },
];

/** Screens reached from a main item count as that item (e.g. a deck belongs to Decks). */
const SECTION: Partial<Record<RouteName, RouteName>> = {
  deck: 'decks',
  study: 'decks',
  options: 'decks',
  edit: 'browse',
};

export function Nav() {
  const route = routeStore().route.value;
  const current = SECTION[route.name] ?? route.name;
  const open = useSignal(false);
  const button = useRef<HTMLButtonElement>(null);
  const container = useRef<HTMLLIElement>(null);
  const moreActive = MORE.some((item) => item.name === current);

  useSignalEffect(() => {
    if (!open.value) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        open.value = false;
        button.current?.focus();
        return;
      }
      if (!container.current?.contains(event.target as Node)) open.value = false;
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  });

  return (
    <nav class="nav" aria-label={t('nav.label')}>
      <ul class="nav__list">
        {MAIN.map((item) => (
          <li key={item.name}>
            <Link
              to={{ name: item.name }}
              class="nav__item"
              aria-current={current === item.name ? 'page' : undefined}
              onClick={() => {
                open.value = false;
              }}
            >
              <NavIcon name={item.icon} />
              <span>{t(item.label)}</span>
            </Link>
          </li>
        ))}
        <li ref={container}>
          <button
            ref={button}
            type="button"
            class="nav__item"
            aria-expanded={open.value}
            aria-controls="nav-more"
            data-active={moreActive ? 'true' : undefined}
            onClick={() => {
              open.value = !open.value;
            }}
          >
            <NavIcon name="more" />
            <span>{t('nav.more')}</span>
          </button>
          <ul id="nav-more" class="nav__menu" hidden={!open.value}>
            {MORE.map((item) => (
              <li key={item.name}>
                <Link
                  to={{ name: item.name }}
                  aria-current={current === item.name ? 'page' : undefined}
                  onClick={() => {
                    open.value = false;
                  }}
                >
                  {t(item.label)}
                </Link>
              </li>
            ))}
          </ul>
        </li>
      </ul>
    </nav>
  );
}
