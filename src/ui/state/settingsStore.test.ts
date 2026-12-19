// TC-247 (AC-IU-052-2; FR-120…FR-124): the settings store applies the theme as data-theme and
// color-scheme on <html>, resolves nightMode from the theme and prefers-color-scheme, switches the
// language at once and persists both (settings.set, mirrored in localStorage for the first paint),
// and saves the collection options; FSRS goes through presets.setFsrs.
import { afterEach, describe, expect, it } from 'vitest';
import { createI18n } from '../i18n';
import type { RpcClient } from './rpcClient';
import { createSettingsStore, type MediaQueryLike } from './settingsStore';
import { flush } from './testing';

const OPTIONS = {
  rollover: 4,
  learnAheadMinutes: 20,
  timeboxMinutes: 0,
  showIntervals: true,
  showRemaining: true,
  fsrs: false,
};

function fakeRpc(state = { settings: { theme: 'system', language: 'auto' }, options: OPTIONS }) {
  const calls: Array<[string, unknown]> = [];
  let current = structuredClone(state);
  const rpc: RpcClient = {
    call: <T>(method: string, params?: unknown) => {
      calls.push([method, params]);
      if (method === 'settings.set') {
        const change = params as { settings?: object; options?: object };
        current = {
          settings: { ...current.settings, ...change.settings },
          options: { ...current.options, ...change.options },
        };
      }
      if (method === 'presets.setFsrs') current.options.fsrs = (params as { enabled: boolean }).enabled;
      return Promise.resolve(structuredClone(current) as T);
    },
    onEvent: () => () => undefined,
    onRestart: () => () => undefined,
    terminate: () => undefined,
  };
  return { rpc, calls };
}

function darkQuery(matches: boolean): MediaQueryLike & { flip(value: boolean): void } {
  const listeners = new Set<() => void>();
  const query = {
    matches,
    addEventListener: (_: 'change', listener: () => void) => listeners.add(listener),
    flip(value: boolean) {
      query.matches = value;
      for (const listener of listeners) listener();
    },
  };
  return query;
}

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => {
      data.clear();
    },
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => data.delete(k),
    setItem: (k, v) => data.set(k, v),
  };
}

function setup(options: { dark?: boolean; storage?: Storage } = {}) {
  const root = document.createElement('html');
  const i18n = createI18n({ languages: ['en-US'] });
  const media = darkQuery(options.dark ?? false);
  const storage = options.storage ?? memoryStorage();
  const store = createSettingsStore({ root, i18n, media, storage });
  return { root, i18n, media, storage, store };
}

afterEach(() => {
  document.documentElement.removeAttribute('data-theme');
});

describe('TC-247 settings store', () => {
  it('applies the theme on <html>, resolves nightMode and persists the choice', async () => {
    const { root, media, storage, store } = setup({ dark: true });
    const { rpc, calls } = fakeRpc();
    await store.load(rpc);
    expect(root.hasAttribute('data-theme')).toBe(false);
    expect(store.nightMode.value).toBe(true);
    media.flip(false);
    expect(store.nightMode.value).toBe(false);

    await store.setTheme('dark');
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');
    expect(store.nightMode.value).toBe(true);
    expect(calls.at(-1)).toEqual(['settings.set', { settings: { theme: 'dark' } }]);
    expect(storage.getItem('recall.theme')).toBe('dark');

    await store.setTheme('light');
    expect(root.getAttribute('data-theme')).toBe('light');
    expect(store.nightMode.value).toBe(false);
    await store.setTheme('system');
    expect(root.hasAttribute('data-theme')).toBe(false);
    expect(root.style.colorScheme).toBe('');
  });

  it('switches the language at once and persists it', async () => {
    const { i18n, storage, store } = setup();
    const { rpc, calls } = fakeRpc();
    await store.load(rpc);
    expect(i18n.t('views.settings')).toBe('Settings');
    await store.setLanguage('de');
    expect(i18n.t('views.settings')).toBe('Einstellungen');
    expect(i18n.locale.value).toBe('de');
    expect(calls.at(-1)).toEqual(['settings.set', { settings: { language: 'de' } }]);
    expect(storage.getItem('recall.language')).toBe('de');
    await store.setLanguage('auto');
    expect(i18n.locale.value).toBe('en');
  });

  it('paints the mirrored theme and language before the settings load, then follows the collection', async () => {
    const storage = memoryStorage({ 'recall.theme': 'dark', 'recall.language': 'de' });
    const { root, i18n, store } = setup({ storage });
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(i18n.locale.value).toBe('de');
    await store.load(fakeRpc({ settings: { theme: 'light', language: 'en' }, options: OPTIONS }).rpc);
    expect(root.getAttribute('data-theme')).toBe('light');
    expect(i18n.locale.value).toBe('en');
    expect(storage.getItem('recall.theme')).toBe('light');
  });

  it('saves collection options and switches FSRS through presets.setFsrs', async () => {
    const { store } = setup();
    const { rpc, calls } = fakeRpc();
    await store.load(rpc);
    expect(store.options.value).toEqual(OPTIONS);
    await store.setOptions({ timeboxMinutes: 10, showIntervals: false });
    expect(calls.at(-1)).toEqual(['settings.set', { options: { timeboxMinutes: 10, showIntervals: false } }]);
    expect(store.options.value).toMatchObject({ timeboxMinutes: 10, showIntervals: false });
    await store.setFsrs(true);
    expect(calls.map(([m]) => m)).toContain('presets.setFsrs');
    await flush();
    expect(store.options.value?.fsrs).toBe(true);
  });

  it('rolls an optimistic change back when saving fails', async () => {
    const { root, store } = setup();
    const { rpc } = fakeRpc();
    await store.load(rpc);
    const failing: RpcClient = { ...rpc, call: () => Promise.reject(new Error('worker gone')) };
    await store.load(failing).catch(() => undefined);
    await expect(store.setTheme('dark')).rejects.toThrow();
    expect(root.hasAttribute('data-theme')).toBe(false);
  });
});
