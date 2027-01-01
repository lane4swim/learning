// App settings and collection options (SCR-013; FR-120…FR-124, API-024). Loaded after the
// collection opens. Applies the theme as `data-theme` and `color-scheme` on <html>, resolves
// nightMode for the card view from the theme and prefers-color-scheme, and switches the UI language
// with i18n().override. Theme and language are mirrored in localStorage so that the first paint of
// the next start matches; the collection's `meta` record stays authoritative. Changes apply at
// once and are rolled back if saving fails.
import { computed, effect, signal, type ReadonlySignal } from '@preact/signals';
import { i18n as appI18n, LOCALES, type I18n, type Locale } from '../i18n';
import type { CollectionOptions, Language, SettingsState, Theme } from '../../worker/services/settings';
import type { RpcClient } from './rpcClient';

export type { CollectionOptions, Language, Theme };

export interface MediaQueryLike {
  readonly matches: boolean;
  addEventListener(type: 'change', listener: () => void): void;
}

export interface SettingsStoreDeps {
  root?: HTMLElement;
  i18n?: I18n;
  media?: MediaQueryLike | null;
  storage?: Storage | null;
}

export type OptionsChange = Partial<Omit<CollectionOptions, 'fsrs'>>;

export interface SettingsStore {
  readonly theme: ReadonlySignal<Theme>;
  readonly language: ReadonlySignal<Language>;
  /** The language in effect. */
  readonly locale: ReadonlySignal<Locale>;
  /** Dark card colours (CardView nightMode): the dark theme, or the system theme on a dark device. */
  readonly nightMode: ReadonlySignal<boolean>;
  /** Null until loaded. */
  readonly options: ReadonlySignal<CollectionOptions | null>;
  /** The motivation features (FR-144); on until the stored setting says otherwise (D-80). */
  readonly motivation: ReadonlySignal<boolean>;
  load(rpc: RpcClient): Promise<void>;
  setTheme(theme: Theme): Promise<void>;
  setLanguage(language: Language): Promise<void>;
  setOptions(change: OptionsChange): Promise<void>;
  setFsrs(enabled: boolean): Promise<void>;
  setMotivation(enabled: boolean): Promise<void>;
}

/** localStorage keys of the app (wipe clears every key with this prefix). */
export const STORAGE_PREFIX = 'recall.';
const THEME_KEY = `${STORAGE_PREFIX}theme`;
const LANGUAGE_KEY = `${STORAGE_PREFIX}language`;
const THEMES: readonly Theme[] = ['system', 'light', 'dark'];
const LANGUAGES: readonly Language[] = ['auto', ...LOCALES];

function read<T extends string>(storage: Storage | null, key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = storage?.getItem(key);
    return value !== null && value !== undefined && (allowed as readonly string[]).includes(value)
      ? (value as T)
      : fallback;
  } catch {
    return fallback;
  }
}

function write(storage: Storage | null, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Storage may be unavailable (private mode); the collection keeps the setting.
  }
}

function defaultMedia(): MediaQueryLike | null {
  return typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function createSettingsStore(deps: SettingsStoreDeps = {}): SettingsStore {
  const root = deps.root ?? document.documentElement;
  const i18n = deps.i18n ?? appI18n();
  const media = deps.media === undefined ? defaultMedia() : deps.media;
  const storage = deps.storage === undefined ? defaultStorage() : deps.storage;

  const theme = signal<Theme>(read(storage, THEME_KEY, THEMES, 'system'));
  const language = signal<Language>(read(storage, LANGUAGE_KEY, LANGUAGES, 'auto'));
  const options = signal<CollectionOptions | null>(null);
  const motivation = signal(true);
  const prefersDark = signal(media?.matches ?? false);
  media?.addEventListener('change', () => {
    prefersDark.value = media.matches;
  });
  let rpc: RpcClient | null = null;

  effect(() => {
    const value = theme.value;
    if (value === 'system') {
      root.removeAttribute('data-theme');
      root.style.colorScheme = '';
    } else {
      root.setAttribute('data-theme', value);
      root.style.colorScheme = value;
    }
    write(storage, THEME_KEY, value);
  });
  effect(() => {
    const value = language.value;
    i18n.override(value === 'auto' ? null : value);
    write(storage, LANGUAGE_KEY, value);
  });

  function client(): RpcClient {
    if (!rpc) throw new Error('settings are not loaded');
    return rpc;
  }

  function apply(state: SettingsState): void {
    theme.value = state.settings.theme;
    language.value = state.settings.language;
    options.value = state.options;
    motivation.value = state.settings.motivation ?? true;
  }

  async function save(change: object, rollback: () => void): Promise<void> {
    try {
      apply(await client().call<SettingsState>('settings.set', change));
    } catch (error) {
      rollback();
      throw error;
    }
  }

  return {
    theme: computed(() => theme.value),
    language: computed(() => language.value),
    locale: computed(() => i18n.locale.value),
    nightMode: computed(() => theme.value === 'dark' || (theme.value === 'system' && prefersDark.value)),
    options: computed(() => options.value),
    motivation: computed(() => motivation.value),

    async load(next) {
      rpc = next;
      apply(await next.call<SettingsState>('settings.get'));
    },

    setTheme(value) {
      const previous = theme.value;
      theme.value = value;
      return save({ settings: { theme: value } }, () => {
        theme.value = previous;
      });
    },

    setLanguage(value) {
      const previous = language.value;
      language.value = value;
      return save({ settings: { language: value } }, () => {
        language.value = previous;
      });
    },

    setOptions(change) {
      const previous = options.value;
      if (previous) options.value = { ...previous, ...change };
      return save({ options: change }, () => {
        options.value = previous;
      });
    },

    setMotivation(enabled) {
      const previous = motivation.value;
      motivation.value = enabled;
      return save({ settings: { motivation: enabled } }, () => {
        motivation.value = previous;
      });
    },

    async setFsrs(enabled) {
      await client().call('presets.setFsrs', { enabled });
      // As in the deck options (IU-045): switching FSRS on computes the cards' memory states.
      if (enabled) await client().call('fsrs.computeStates');
      apply(await client().call<SettingsState>('settings.get'));
    },
  };
}

let shared: SettingsStore | undefined;
/** The app's settings store (created on first use; applies the mirrored theme and language). */
export function settingsStore(): SettingsStore {
  shared ??= createSettingsStore();
  return shared;
}
