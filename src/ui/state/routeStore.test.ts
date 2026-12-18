// TC-120: route store over the History API, base-path aware (§10.1, ADR-010).
import { afterEach, describe, expect, it } from 'vitest';
import { buildPath, createRouteStore, parsePath, type RouteStore } from './routeStore';

const BASE = '/learning/';

describe('TC-120 parsePath (§10.1 routes under /learning/)', () => {
  it.each([
    ['/learning/', 'decks', {}],
    ['/learning/deck/12', 'deck', { id: '12' }],
    ['/learning/study/12', 'study', { id: '12' }],
    ['/learning/add', 'add', {}],
    ['/learning/edit/1734264000000', 'edit', { noteId: '1734264000000' }],
    ['/learning/browse', 'browse', {}],
    ['/learning/notetypes', 'notetypes', {}],
    ['/learning/notetypes/5', 'notetypes', { id: '5' }],
    ['/learning/options/1', 'options', { presetId: '1' }],
    ['/learning/stats', 'stats', {}],
    ['/learning/import', 'import', {}],
    ['/learning/export', 'export', {}],
    ['/learning/settings', 'settings', {}],
    ['/learning/backups', 'backups', {}],
    ['/learning/help', 'help', {}],
    ['/learning/about', 'about', {}],
  ])('%s → %s', (path, name, params) => {
    expect(parsePath(path, '', BASE)).toMatchObject({ name, params });
  });

  it('reads the query, e.g. /browse?q=', () => {
    expect(parsePath('/learning/browse', '?q=deck%3AFrench%20is%3Adue', BASE)).toMatchObject({
      name: 'browse',
      query: { q: 'deck:French is:due' },
    });
  });

  it('decodes params and tolerates a trailing slash', () => {
    expect(parsePath('/learning/deck/a%20b/', '', BASE)).toMatchObject({ name: 'deck', params: { id: 'a b' } });
    expect(parsePath('/learning', '', BASE)).toMatchObject({ name: 'decks' });
  });

  it('maps unknown paths and paths outside the base to not-found', () => {
    expect(parsePath('/learning/nope', '', BASE).name).toBe('not-found');
    expect(parsePath('/learning/deck', '', BASE).name).toBe('not-found');
    expect(parsePath('/learning/deck/1/2', '', BASE).name).toBe('not-found');
    expect(parsePath('/elsewhere/stats', '', BASE).name).toBe('not-found');
  });

  it('builds paths with the base, encoded params and query', () => {
    expect(buildPath({ name: 'deck', params: { id: 'a b' } }, BASE)).toBe('/learning/deck/a%20b');
    expect(buildPath({ name: 'browse', query: { q: 'tag:x' } }, BASE)).toBe('/learning/browse?q=tag%3Ax');
    expect(buildPath({ name: 'decks' }, BASE)).toBe('/learning/');
  });
});

describe('TC-120 route store', () => {
  let store: RouteStore | undefined;
  afterEach(() => {
    store?.dispose();
    history.replaceState(null, '', '/');
  });

  it('starts from the current URL', () => {
    history.replaceState(null, '', '/learning/stats');
    store = createRouteStore({ base: BASE });
    expect(store.route.value.name).toBe('stats');
  });

  it('navigate() updates the URL and the signal; replace does not add an entry', () => {
    history.replaceState(null, '', '/learning/');
    store = createRouteStore({ base: BASE });
    const length = history.length;
    store.navigate({ name: 'deck', params: { id: '7' } });
    expect(location.pathname).toBe('/learning/deck/7');
    expect(store.route.value).toMatchObject({ name: 'deck', params: { id: '7' } });
    expect(history.length).toBe(length + 1);
    store.navigate('/learning/browse?q=x', { replace: true });
    expect(history.length).toBe(length + 1);
    expect(store.route.value).toMatchObject({ name: 'browse', query: { q: 'x' } });
  });

  it('back and forward update the signal', async () => {
    history.replaceState(null, '', '/learning/');
    store = createRouteStore({ base: BASE });
    store.navigate({ name: 'stats' });
    const popped = new Promise((r) => {
      window.addEventListener('popstate', r, { once: true });
    });
    history.back();
    await popped;
    expect(store.route.value.name).toBe('decks');
  });

  it('exposes the route as a read-only signal and replaces the value on change', () => {
    history.replaceState(null, '', '/learning/');
    store = createRouteStore({ base: BASE });
    const before = store.route.value;
    store.navigate({ name: 'add' });
    expect(store.route.value).not.toBe(before);
    expect(before.name).toBe('decks');
    const route = store.route as unknown as { value: unknown };
    expect(() => {
      route.value = before;
    }).toThrow();
  });
});
