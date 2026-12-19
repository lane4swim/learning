// Deck-options validation (BR-040, §10.5) and the step syntax ("1m 10m 1d"; units s, m, h, d,
// no unit = minutes). Steps are stored in minutes, as Anki does (F.2.3). BR-040 names the ranges
// for steps, desired retention, maxIvl, initialFactor, hardFactor and the FSRS parameters; the
// other numeric ranges follow Anki's deck options screen.
import type { Preset } from '../model/types';

export const MAX_STEPS = 20;
const MAX_STEP_MINUTES = 365 * 1440;
const MAX_LIMIT = 9999;

export type StepsError = 'empty' | 'invalid' | 'notPositive' | 'tooLong' | 'tooMany';
export type ParsedSteps = { ok: true; minutes: number[] } | { ok: false; reason: StepsError };

const UNIT_MINUTES: Record<string, number> = { s: 1 / 60, m: 1, h: 60, d: 1440, '': 1 };
const STEP = /^(\d+(?:\.\d+)?)([smhd]?)$/u;

/** Round away binary noise from unit conversion (30s → 0.5 exactly). */
const tidy = (value: number): number => Math.round(value * 1e6) / 1e6;

function checkSteps(minutes: readonly number[]): StepsError | null {
  if (minutes.length === 0) return 'empty';
  if (minutes.length > MAX_STEPS) return 'tooMany';
  if (minutes.some((m) => !Number.isFinite(m))) return 'invalid';
  if (minutes.some((m) => m <= 0)) return 'notPositive';
  if (minutes.some((m) => m > MAX_STEP_MINUTES)) return 'tooLong';
  return null;
}

export function parseSteps(text: string): ParsedSteps {
  const tokens = text
    .trim()
    .split(/\s+/u)
    .filter((token) => token !== '');
  const minutes: number[] = [];
  for (const token of tokens) {
    const match = STEP.exec(token.toLowerCase());
    if (!match) return { ok: false, reason: 'invalid' };
    minutes.push(tidy(Number(match[1]) * (UNIT_MINUTES[match[2] ?? ''] ?? 1)));
  }
  const error = checkSteps(minutes);
  return error === null ? { ok: true, minutes } : { ok: false, reason: error };
}

function formatStep(minutes: number): string {
  if (minutes >= 1440 && minutes % 1440 === 0) return `${String(minutes / 1440)}d`;
  if (minutes >= 60 && minutes % 60 === 0) return `${String(minutes / 60)}h`;
  if (Number.isInteger(minutes)) return `${String(minutes)}m`;
  const seconds = tidy(minutes * 60);
  return Number.isInteger(seconds) ? `${String(seconds)}s` : `${String(minutes)}m`;
}

export function formatSteps(minutes: readonly number[]): string {
  return minutes.map(formatStep).join(' ');
}

export interface OptionIssue {
  /** Dotted path in the preset record, e.g. `new.perDay` or `new.ints.0`. */
  field: string;
  /** A message key: a StepsError, `range`, `integer`, `required`, `unusual` or `useDefaultParameters`. */
  message: string;
}

export interface PresetValidation {
  errors: OptionIssue[];
  warnings: OptionIssue[];
}

/** FSRS parameter keys with the counts BR-040 and D-37 allow. */
const FSRS_KEYS: Array<['fsrsParams6' | 'fsrsParams5' | 'fsrsWeights', number[]]> = [
  ['fsrsParams6', [21]],
  ['fsrsParams5', [19]],
  ['fsrsWeights', [17, 19]],
];

export function validatePreset(preset: Preset): PresetValidation {
  const errors: OptionIssue[] = [];
  const warnings: OptionIssue[] = [];

  const range = (field: string, value: number, min: number, max: number, integer = false): void => {
    if (!Number.isFinite(value) || value < min || value > max) errors.push({ field, message: 'range' });
    else if (integer && !Number.isInteger(value)) errors.push({ field, message: 'integer' });
  };
  const steps = (field: string, minutes: readonly number[]): void => {
    const error = checkSteps(minutes);
    if (error !== null) errors.push({ field, message: error });
  };

  if (preset.name.trim() === '') errors.push({ field: 'name', message: 'required' });
  steps('new.delays', preset.new.delays);
  steps('lapse.delays', preset.lapse.delays);
  range('new.perDay', preset.new.perDay, 0, MAX_LIMIT, true);
  range('rev.perDay', preset.rev.perDay, 0, MAX_LIMIT, true);
  range('new.ints.0', preset.new.ints[0], 1, 36500, true);
  range('new.ints.1', preset.new.ints[1], 1, 36500, true);
  range('new.initialFactor', preset.new.initialFactor, 1300, 10000, true);
  range('rev.maxIvl', preset.rev.maxIvl, 1, 36500, true);
  range('rev.ease4', preset.rev.ease4, 1, 5);
  range('rev.ivlFct', preset.rev.ivlFct, 0.5, 2);
  range('lapse.mult', preset.lapse.mult, 0, 1);
  range('lapse.minInt', preset.lapse.minInt, 1, 36500, true);
  range('lapse.leechFails', preset.lapse.leechFails, 1, MAX_LIMIT, true);
  range('maxTaken', preset.maxTaken, 30, 600, true);
  range('desiredRetention', preset.desiredRetention, 0.7, 0.99);

  const hard = preset.rev.hardFactor;
  if (!Number.isFinite(hard) || hard <= 0) errors.push({ field: 'rev.hardFactor', message: 'range' });
  else if (hard < 1 || hard > 2) warnings.push({ field: 'rev.hardFactor', message: 'unusual' });

  for (const [key, counts] of FSRS_KEYS) {
    const params = preset[key];
    if (params === undefined || params.length === 0) continue;
    if (!counts.includes(params.length) || !params.every((p) => Number.isFinite(p))) {
      warnings.push({ field: key, message: 'useDefaultParameters' });
    }
  }
  return { errors, warnings };
}
