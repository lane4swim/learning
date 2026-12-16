// Service worker core (FR-112, FR-113, §11.5). Route modules in ./routes/*.ts are discovered at
// build time, so later packages (e.g. the media route of IU-037) add a file instead of editing this one.
declare const self: ServiceWorkerGlobalScope;

export interface Route {
  /** True if this route answers the request. Only same-origin GET requests are offered. */
  match(request: Request, url: URL): boolean;
  handle(event: FetchEvent): Promise<Response>;
}

export interface RouteModule {
  route?: Route;
  /** Higher matches first. Default 0. */
  priority?: number;
  /** Runs during `install` (e.g. precaching). A rejection fails the install. */
  install?(): Promise<void>;
  /** Runs during `activate` (e.g. deleting old caches). */
  activate?(): Promise<void>;
}

const modules = Object.values(import.meta.glob<RouteModule>('./routes/*.ts', { eager: true })).sort(
  (a, b) => (b.priority ?? 0) - (a.priority ?? 0),
);

self.addEventListener('install', (event) => {
  // No skipWaiting() here: a new version waits until the page calls applyUpdate() (FR-113, WF-06).
  event.waitUntil(Promise.all(modules.map(async (m) => m.install?.())));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await Promise.all(modules.map(async (m) => m.activate?.()));
      // Controls pages opened before the first install; this never reloads them.
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data: unknown = event.data;
  if (typeof data === 'object' && data !== null && 'type' in data && data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const module = modules.find((m) => m.route?.match(request, url));
  if (module?.route) event.respondWith(module.route.handle(event));
});
