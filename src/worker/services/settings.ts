// settings.get / settings.set (API-024; FR-120…FR-124; §8.4 ENT-Settings). The app settings
// (theme, language) live in the collection's `meta` record `settings`, so they travel with
// backups; the collection options are fields of the collection config. Changes are written in one
// command, are not undoable and take no automatic backup. FSRS on/off is only read here: it is
// switched with presets.setFsrs (API-005).
import type { CollectionConfig, Settings } from '../../domain/model/types';
import { RecallError } from '../../shared/errors';
import type { MethodContext } from '../rpc/types';
import { createReader, createRepo } from '../store/repo';
import { runCommand } from '../store/tx';
import { collectionDb } from './collection';

export const THEMES = ['system', 'light', 'dark'] as const;
export const LANGUAGES = ['auto', 'en', 'de'] as const;
export type Theme = (typeof THEMES)[number];
export type Language = (typeof LANGUAGES)[number];

export interface AppSettings {
  theme: Theme;
  language: Language;
  /**
   * The motivation features of EP-12 (FR-144, D-79); on unless set to false (D-80b). settings.get
   * always returns it; optional so that callers written before EP-12 still type-check.
   */
  motivation?: boolean;
}

export interface CollectionOptions {
  /** Hour at which the next day starts (config.rollover), 0–23. */
  rollover: number;
  /** Learn ahead limit in minutes (config.collapseTime in seconds), 0–1440. */
  learnAheadMinutes: number;
  /** Timebox in minutes, 0 = off (config.timeLim in seconds), 0–1440. */
  timeboxMinutes: number;
  /** Next intervals above the rating buttons (config.estTimes). */
  showIntervals: boolean;
  /** Remaining counts in the review screen (config.dueCounts). */
  showRemaining: boolean;
  /** Read only; switched with presets.setFsrs. */
  fsrs: boolean;
}

export interface SettingsState {
  settings: AppSettings;
  options: CollectionOptions;
}

export interface SettingsChange {
  settings?: Partial<AppSettings>;
  options?: Partial<Omit<CollectionOptions, 'fsrs'>>;
}

const DEFAULT_SETTINGS: AppSettings = { theme: 'system', language: 'auto', motivation: true };

function refuse(field: string, message: string): never {
  throw new RecallError('VALIDATION', message, { field });
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;

function integerIn(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    refuse(field, `${field} must be a whole number from ${String(min)} to ${String(max)}`);
  }
  return value;
}

function booleanOf(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') refuse(field, `${field} must be true or false`);
  return value;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    refuse(field, `${field} must be one of ${allowed.join(', ')}`);
  }
  return value as T;
}

/** Validates settings.set params (§9.5: VALIDATION with details.field). */
export function parseChange(params: unknown): SettingsChange {
  if (!isPlainObject(params)) refuse('params', 'settings.set takes an object');
  const { settings, options, ...rest } = params;
  const unknown = Object.keys(rest);
  if (unknown.length > 0) refuse(unknown[0] ?? 'params', `Unknown parameter: ${unknown.join(', ')}`);
  const change: SettingsChange = {};
  if (settings !== undefined) {
    if (!isPlainObject(settings)) refuse('settings', 'settings must be an object');
    const out: Partial<AppSettings> = {};
    for (const [key, value] of Object.entries(settings)) {
      if (key === 'theme') out.theme = oneOf(value, THEMES, 'settings.theme');
      else if (key === 'language') out.language = oneOf(value, LANGUAGES, 'settings.language');
      else if (key === 'motivation') out.motivation = booleanOf(value, 'settings.motivation');
      else refuse(`settings.${key}`, `Unknown setting: ${key}`);
    }
    change.settings = out;
  }
  if (options !== undefined) {
    if (!isPlainObject(options)) refuse('options', 'options must be an object');
    const out: NonNullable<SettingsChange['options']> = {};
    for (const [key, value] of Object.entries(options)) {
      const field = `options.${key}`;
      if (key === 'rollover') out.rollover = integerIn(value, field, 0, 23);
      else if (key === 'learnAheadMinutes') out.learnAheadMinutes = integerIn(value, field, 0, 1440);
      else if (key === 'timeboxMinutes') out.timeboxMinutes = integerIn(value, field, 0, 1440);
      else if (key === 'showIntervals') out.showIntervals = booleanOf(value, field);
      else if (key === 'showRemaining') out.showRemaining = booleanOf(value, field);
      else if (key === 'fsrs') refuse(field, 'FSRS is switched with presets.setFsrs');
      else refuse(field, `Unknown option: ${key}`);
    }
    change.options = out;
  }
  return change;
}

function settingsOf(stored: Settings): AppSettings {
  const theme = (THEMES as readonly unknown[]).includes(stored.theme)
    ? (stored.theme as Theme)
    : DEFAULT_SETTINGS.theme;
  const language = (LANGUAGES as readonly unknown[]).includes(stored.language)
    ? (stored.language as Language)
    : DEFAULT_SETTINGS.language;
  const motivation = typeof stored.motivation === 'boolean' ? stored.motivation : true;
  return { theme, language, motivation };
}

function optionsOf(config: CollectionConfig): CollectionOptions {
  return {
    rollover: config.rollover,
    learnAheadMinutes: Math.round(config.collapseTime / 60),
    timeboxMinutes: Math.round(config.timeLim / 60),
    showIntervals: config.estTimes,
    showRemaining: config.dueCounts,
    fsrs: config.fsrs,
  };
}

function withOptions(config: CollectionConfig, options: NonNullable<SettingsChange['options']>): CollectionConfig {
  return {
    ...config,
    ...(options.rollover === undefined ? {} : { rollover: options.rollover }),
    ...(options.learnAheadMinutes === undefined ? {} : { collapseTime: options.learnAheadMinutes * 60 }),
    ...(options.timeboxMinutes === undefined ? {} : { timeLim: options.timeboxMinutes * 60 }),
    ...(options.showIntervals === undefined ? {} : { estTimes: options.showIntervals }),
    ...(options.showRemaining === undefined ? {} : { dueCounts: options.showRemaining }),
  };
}

function requireConfig(record: { value: unknown } | undefined): CollectionConfig {
  if (!record) throw new RecallError('INTERNAL', 'The collection has no config (collection.open first)');
  return record.value as CollectionConfig;
}

const storedSettings = (record: { value: unknown } | undefined): Settings =>
  isPlainObject(record?.value) ? record.value : {};

export async function getSettings(ctx: MethodContext): Promise<SettingsState> {
  const reader = createReader(await collectionDb(ctx.services));
  const [config, settings] = await Promise.all([reader.get('meta', 'config'), reader.get('meta', 'settings')]);
  return { settings: settingsOf(storedSettings(settings)), options: optionsOf(requireConfig(config)) };
}

export async function setSettings(ctx: MethodContext, change: SettingsChange): Promise<SettingsState> {
  const db = await collectionDb(ctx.services);
  return runCommand(db, ['meta'], ctx.services.lock, async (tx) => {
    const repo = createRepo(tx);
    let config = requireConfig(await repo.get('meta', 'config'));
    let settings = storedSettings(await repo.get('meta', 'settings'));
    if (change.settings && Object.keys(change.settings).length > 0) {
      // Unknown keys already stored (a newer app version) are kept.
      settings = { ...settings, ...change.settings };
      await repo.put('meta', { key: 'settings', value: settings });
    }
    if (change.options && Object.keys(change.options).length > 0) {
      config = withOptions(config, change.options);
      await repo.put('meta', { key: 'config', value: config });
    }
    return { settings: settingsOf(settings), options: optionsOf(config) };
  });
}
