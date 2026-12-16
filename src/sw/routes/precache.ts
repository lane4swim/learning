// App shell (§11.5, §13.2): precache every built file; network-first for index.html with the
// cached copy as fallback; navigation fallback for deep links; cache-first for the other files
// (hashed assets, manifest, icons), which are versioned by the cache name.
import type { Route } from '../sw';

declare const self: ServiceWorkerGlobalScope & { __RECALL_PRECACHE__?: PrecacheEntry[] };
declare const __RECALL_BUILD_ID__: string;

interface PrecacheEntry {
  /** Relative to the scope, e.g. "assets/index-abc123.js". */
  url: string;
  revision: string;
}

export const CACHE_PREFIX = 'recall-precache-';
const CACHE = `${CACHE_PREFIX}${__RECALL_BUILD_ID__}`;
/** How long a navigation waits for the network before it uses the cached shell. */
const NETWORK_TIMEOUT_MS = 3000;

const scope = (): string => self.registration.scope;
const absolute = (url: string): string => new URL(url, scope()).href;
const entries = self.__RECALL_PRECACHE__ ?? [];
const precached = (): Set<string> => new Set(entries.map((e) => absolute(e.url)));
const indexUrl = (): string => absolute('index.html');

export async function install(): Promise<void> {
  const cache = await caches.open(CACHE);
  // `reload` bypasses the HTTP cache (GitHub Pages sends max-age=600).
  await cache.addAll(entries.map((e) => new Request(absolute(e.url), { cache: 'reload' })));
}

export async function activate(): Promise<void> {
  const names = await caches.keys();
  await Promise.all(names.filter((n) => n.startsWith(CACHE_PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
}

async function fromNetwork(url: string): Promise<Response | undefined> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, NETWORK_TIMEOUT_MS);
  try {
    const response = await fetch(url, { cache: 'no-cache', signal: controller.signal });
    return response.ok ? response : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

async function cached(url: string): Promise<Response | undefined> {
  const cache = await caches.open(CACHE);
  return cache.match(url);
}

/** A navigation inside the scope to an app path (no file extension) gets the app shell. */
function isAppNavigation(request: Request, url: URL): boolean {
  if (request.mode !== 'navigate' || !url.href.startsWith(scope())) return false;
  const last = url.pathname.split('/').at(-1) ?? '';
  return last === '' || last === 'index.html' || !last.includes('.');
}

export const route: Route = {
  match(request, url) {
    return isAppNavigation(request, url) || precached().has(url.origin + url.pathname);
  },
  async handle(event) {
    const url = new URL(event.request.url);
    if (isAppNavigation(event.request, url)) {
      return (await fromNetwork(indexUrl())) ?? (await cached(indexUrl())) ?? fetch(event.request);
    }
    return (await cached(url.origin + url.pathname)) ?? fetch(event.request);
  },
};
