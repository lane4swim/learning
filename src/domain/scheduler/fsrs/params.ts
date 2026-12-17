// FSRS parameters from the preset (F.2.3 keys; BR-040, FR-084): fsrsParams6 (21 values),
// else fsrsParams5 (19), else fsrsWeights (17 or 19, FSRS-4.5/5). Empty keys mean "default";
// anything else that is not usable falls back to the default parameters with a warning.
import { default_w } from 'ts-fsrs';
import type { Preset } from '../../model/types';

export interface FsrsWarning {
  code: 'fsrs-params-invalid' | 'fsrs-retention-invalid';
  message: string;
}

/** FSRS-6 default parameters w0…w20 of the pinned ts-fsrs release (ADR-007). */
export const DEFAULT_PARAMS: readonly number[] = Object.freeze([...default_w]);

export const DEFAULT_RETENTION = 0.9;

const usable = (values: readonly number[], lengths: readonly number[]): boolean =>
  lengths.includes(values.length) && values.every((v) => Number.isFinite(v));

export function resolveParams(preset: Preset): { w: number[]; warning: FsrsWarning | null } {
  const candidates: Array<[readonly number[] | undefined, readonly number[], string]> = [
    [preset.fsrsParams6, [21], 'fsrsParams6'],
    [preset.fsrsParams5, [19], 'fsrsParams5'],
    [preset.fsrsWeights, [17, 19], 'fsrsWeights'],
  ];
  for (const [values, lengths, key] of candidates) {
    if (!values || values.length === 0) continue;
    if (usable(values, lengths)) return { w: [...values], warning: null };
    return {
      w: [...DEFAULT_PARAMS],
      warning: {
        code: 'fsrs-params-invalid',
        message: `${key} needs ${lengths.join(' or ')} finite values; using the default parameters`,
      },
    };
  }
  return { w: [...DEFAULT_PARAMS], warning: null };
}

/** Desired retention 0.70–0.99 (BR-040), else 0.9 with a warning. */
export function resolveRetention(preset: Preset): { retention: number; warning: FsrsWarning | null } {
  const value = preset.desiredRetention;
  if (Number.isFinite(value) && value >= 0.7 && value <= 0.99) return { retention: value, warning: null };
  return {
    retention: DEFAULT_RETENTION,
    warning: { code: 'fsrs-retention-invalid', message: 'desired retention must be 0.70–0.99; using 0.9' },
  };
}
