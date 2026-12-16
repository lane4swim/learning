// i18n (FR-121, NFR-L10N-001, D-23): English and German, chosen from the device language; an
// override action (persisted later by the settings screen, IU-052). Messages are ICU strings in
// src/ui/i18n/<locale>/<area>.json, discovered by glob; keys are "<area>.<key>".
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { formatMessage, type MessageValues } from './format';

export const LOCALES = ['en', 'de'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

export type Catalog = Readonly<Record<Locale, Readonly<Record<string, string>>>>;

function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/** Loads every src/ui/i18n/<locale>/<area>.json into "<area>.<key>" → message, per locale. */
function loadCatalog(): Catalog {
  const files = import.meta.glob<Record<string, string>>('./*/*.json', { eager: true, import: 'default' });
  const catalog: Record<Locale, Record<string, string>> = { en: {}, de: {} };
  for (const [path, messages] of Object.entries(files)) {
    const match = /^\.\/([^/]+)\/([^/]+)\.json$/.exec(path);
    const locale = match?.[1] ?? '';
    const area = match?.[2];
    if (!area || !isLocale(locale)) continue;
    for (const [key, message] of Object.entries(messages)) catalog[locale][`${area}.${key}`] = message;
  }
  return catalog;
}

/** The first supported language of the device's preference list, by base language; else English. */
export function pickLocale(languages: readonly string[]): Locale {
  for (const tag of languages) {
    const base = tag.toLowerCase().split('-')[0] ?? '';
    if (isLocale(base)) return base;
  }
  return DEFAULT_LOCALE;
}

export interface I18n {
  readonly locale: ReadonlySignal<Locale>;
  /** Switches the language now; null returns to the device language. Not persisted here. */
  override(locale: Locale | null): void;
  /** Formats "<area>.<key>"; reading it in a component re-renders on a locale change. */
  t(key: string, values?: MessageValues): string;
}

export interface I18nOptions {
  languages?: readonly string[];
  catalog?: Catalog;
}

export function createI18n({ languages = navigator.languages, catalog = loadCatalog() }: I18nOptions = {}): I18n {
  const detected = pickLocale(languages);
  const chosen = signal<Locale | null>(null);
  const locale = computed(() => chosen.value ?? detected);
  return {
    locale,
    override(next) {
      chosen.value = next;
    },
    t(key, values = {}) {
      const current = locale.value;
      const message = catalog[current][key] ?? catalog[DEFAULT_LOCALE][key];
      if (message === undefined) return key;
      try {
        return formatMessage(message, values, current);
      } catch {
        return key;
      }
    },
  };
}

let shared: I18n | undefined;
/** The app's i18n instance (created on first use). */
export function i18n(): I18n {
  shared ??= createI18n();
  return shared;
}

/** Shorthand for i18n().t. */
export function t(key: string, values?: MessageValues): string {
  return i18n().t(key, values);
}
