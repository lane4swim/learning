// Navigation icons (decorative; the label names the item).
import type { JSX } from 'preact';

const paths: Record<string, string> = {
  decks: 'M4 7h12v12H4z M8 3h12v12',
  add: 'M12 5v14 M5 12h14',
  browse: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z M16 16l4 4',
  stats: 'M5 20V11 M12 20V5 M19 20v-7',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
};

export function NavIcon({ name }: { name: keyof typeof paths }): JSX.Element {
  return (
    <svg
      class="nav__icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={name === 'more' ? 3 : 2}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name]} />
    </svg>
  );
}
