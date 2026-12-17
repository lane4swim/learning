// Review intervals (BR-031) with fuzz (BR-034) and the lapse interval (BR-033).
import type { Card, Preset } from '../../model/types';
import { fuzzInterval } from './fuzz';

export const MIN_FACTOR = 1300;

/** Ease change, never below 1.30 (BR-032). */
export function adjustFactor(factor: number, change: number): number {
  return Math.max(MIN_FACTOR, factor + change);
}

export interface ReviewIntervals {
  hard: number;
  good: number;
  easy: number;
}

/**
 * Hard/Good/Easy intervals of a review card: raw formula, its minimum, rounded, capped at maxIvl,
 * then fuzzed with r; each fuzzed interval stays above the previous one (BR-031, BR-034).
 */
export function reviewIntervals(card: Card, preset: Preset, today: number, r: number): ReviewIntervals {
  const { hardFactor, ivlFct: fct, ease4: easyBonus, maxIvl } = preset.rev;
  const ease = card.factor / 1000;
  const daysLate = Math.max(0, today - card.due);
  const cap = (days: number): number => Math.max(1, Math.min(Math.round(days), maxIvl));

  const hardMin = hardFactor > 1 ? card.ivl + 1 : 1;
  const hard = cap(Math.max(card.ivl * hardFactor * fct, hardMin));
  const good = cap(Math.max((card.ivl + daysLate / 2) * ease * fct, hard + 1));
  const easy = cap(Math.max((card.ivl + daysLate) * ease * easyBonus * fct, good + 1));

  const hardFuzzed = fuzzInterval(hard, r, hardMin, maxIvl);
  const goodFuzzed = fuzzInterval(good, r, hardFuzzed + 1, maxIvl);
  const easyFuzzed = fuzzInterval(easy, r, goodFuzzed + 1, maxIvl);
  return { hard: hardFuzzed, good: goodFuzzed, easy: easyFuzzed };
}

/** BR-033: max(minInt, round(ivl · mult)), capped at maxIvl. */
export function lapseInterval(card: Card, preset: Preset): number {
  const { minInt, mult } = preset.lapse;
  return Math.max(1, Math.min(Math.max(minInt, Math.round(card.ivl * mult)), preset.rev.maxIvl));
}
