// Route store (ADR-010): the URL is the source of truth; the store mirrors it in a read-only
// signal and changes it only through the History API. Base-path aware (GitHub Pages /learning/).
import { computed, signal, type ReadonlySignal } from '@preact/signals';

/** Routes of spec §10.1. */
export type RouteName =
  | 'decks'
  | 'deck'
  | 'study'
  | 'add'
  | 'edit'
  | 'browse'
  | 'notetypes'
  | 'options'
  | 'stats'
  | 'import'
  | 'export'
  | 'settings'
  | 'backups'
  | 'help'
  | 'about'
  | 'not-found';

export interface Route {
  name: RouteName;
  params: Readonly<Record<string, string>>;
  query: Readonly<Record<string, string>>;
  /** Path below the base, e.g. "deck/12". */
  path: string;
}

export interface RouteTarget {
  name: Exclude<RouteName, 'not-found'>;
  params?: Record<string, string>;
  query?: Record<string, string>;
}

/**
 * Path patterns below the base; ":name" segments are params. `notetypes` has a list and a detail
 * form, and `help` is an addition to §10.1 (owner decision 2026-12-16, pending a spec update).
 */
export const ROUTE_PATTERNS: ReadonlyArray<readonly [RouteTarget['name'], string]> = [
  ['decks', ''],
  ['deck', 'deck/:id'],
  ['study', 'study/:id'],
  ['add', 'add'],
  ['edit', 'edit/:noteId'],
  ['browse', 'browse'],
  ['notetypes', 'notetypes'],
  ['notetypes', 'notetypes/:id'],
  ['options', 'options/:presetId'],
  ['stats', 'stats'],
  ['import', 'import'],
  ['export', 'export'],
  ['settings', 'settings'],
  ['backups', 'backups'],
  ['help', 'help'],
  ['about', 'about'],
];

function normaliseBase(base: string): string {
  return base.endsWith('/') ? base : `${base}/`;
}

function segments(path: string): string[] {
  return path.split('/').filter((s) => s !== '');
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parsePath(pathname: string, search: string, base: string): Route {
  const root = normaliseBase(base);
  const query = Object.fromEntries(new URLSearchParams(search));
  const inBase = pathname === root.slice(0, -1) ? '' : pathname.startsWith(root) ? pathname.slice(root.length) : null;
  if (inBase === null) return { name: 'not-found', params: {}, query, path: pathname };
  const parts = segments(inBase);
  for (const [name, pattern] of ROUTE_PATTERNS) {
    const expected = segments(pattern);
    if (expected.length !== parts.length) continue;
    const params: Record<string, string> = {};
    const matches = expected.every((segment, i) => {
      const actual = parts[i] ?? '';
      if (segment.startsWith(':')) {
        params[segment.slice(1)] = safeDecode(actual);
        return true;
      }
      return segment === actual;
    });
    if (matches) return { name, params, query, path: parts.join('/') };
  }
  return { name: 'not-found', params: {}, query, path: parts.join('/') };
}

export function buildPath(target: RouteTarget, base: string): string {
  const patterns = ROUTE_PATTERNS.filter(([name]) => name === target.name).map(([, p]) => p);
  const params = target.params ?? {};
  // Prefer the most specific pattern whose params are all given (e.g. notetypes/:id over notetypes).
  const pattern =
    patterns
      .filter((p) => segments(p).every((s) => !s.startsWith(':') || s.slice(1) in params))
      .sort((a, b) => segments(b).length - segments(a).length)[0] ?? '';
  const path = segments(pattern)
    .map((s) => (s.startsWith(':') ? encodeURIComponent(params[s.slice(1)] ?? '') : s))
    .join('/');
  const search = new URLSearchParams(target.query ?? {}).toString();
  return `${normaliseBase(base)}${path}${search ? `?${search}` : ''}`;
}

export interface RouteStore {
  readonly route: ReadonlySignal<Route>;
  navigate(to: RouteTarget | string, options?: { replace?: boolean }): void;
  /** Builds an href for links (base included). */
  href(to: RouteTarget): string;
  dispose(): void;
}

export interface RouteStoreOptions {
  base?: string;
  win?: Window;
}

export function createRouteStore({
  base = import.meta.env.BASE_URL,
  win = window,
}: RouteStoreOptions = {}): RouteStore {
  const read = (): Route => parsePath(win.location.pathname, win.location.search, base);
  const current = signal<Route>(read());
  const sync = (): void => {
    current.value = read();
  };
  win.addEventListener('popstate', sync);

  return {
    route: computed(() => current.value),
    navigate(to, { replace = false } = {}) {
      const url = typeof to === 'string' ? to : buildPath(to, base);
      if (replace) win.history.replaceState(null, '', url);
      else win.history.pushState(null, '', url);
      sync();
    },
    href: (to) => buildPath(to, base),
    dispose() {
      win.removeEventListener('popstate', sync);
    },
  };
}

let shared: RouteStore | undefined;
/** The app's route store (created on first use). */
export function routeStore(): RouteStore {
  shared ??= createRouteStore();
  return shared;
}
