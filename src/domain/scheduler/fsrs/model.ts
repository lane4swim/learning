// Adapter over ts-fsrs (ADR-007, FSRS-6): memory-state transitions (BR-038, D-36), intervals
// and the SM-2 → FSRS derivation (BR-039). Fuzz is ours (BR-034), so ts-fsrs fuzz stays off.
import { FSRSAlgorithm, generatorParameters, Rating as FsrsRating, type Grade } from 'ts-fsrs';
import type { Preset } from '../../model/types';
import { resolveParams, resolveRetention, type FsrsWarning } from './params';

/** Our ratings 1–4 as ts-fsrs grades. */
export const GRADES: readonly Grade[] = [FsrsRating.Again, FsrsRating.Hard, FsrsRating.Good, FsrsRating.Easy];

export interface MemoryState {
  stability: number;
  difficulty: number;
}

export interface FsrsModel {
  readonly w: readonly number[];
  readonly retention: number;
  /** The first problem found in the preset's FSRS options, if any. */
  readonly warning: FsrsWarning | null;
  /** State after answering with `rating` after `elapsedDays` (0 = same day); null = new card. */
  next(state: MemoryState | null, elapsedDays: number, rating: 1 | 2 | 3 | 4): MemoryState;
  /** BR-038 interval for a stability: rounded, at least 1, at most maxIvl (before fuzz). */
  interval(stability: number): number;
  /** State inferred from SM-2 ease and interval, as Anki does (BR-039). */
  fromSm2(factor: number, ivl: number): MemoryState;
}

/** Retention the SM-2 scheduler is assumed to have produced (Anki's historical retention default). */
const SM2_RETENTION = 0.9;

export function createFsrsModel(preset: Preset): FsrsModel {
  const params = resolveParams(preset);
  const retention = resolveRetention(preset);
  const algorithm = new FSRSAlgorithm(
    generatorParameters({
      w: params.w,
      request_retention: retention.retention,
      maximum_interval: preset.rev.maxIvl,
      enable_fuzz: false,
      enable_short_term: true,
    }),
  );
  const w = algorithm.parameters.w;
  const decay = -(w[20] ?? 0.5);
  const factor = Math.pow(0.9, 1 / decay) - 1;

  return {
    w,
    retention: retention.retention,
    warning: params.warning ?? retention.warning,
    next(state, elapsedDays, rating) {
      return algorithm.next_state(state, Math.max(0, elapsedDays), GRADES[rating - 1] ?? FsrsRating.Again);
    },
    interval(stability) {
      return algorithm.next_interval(stability, 0);
    },
    fromSm2(ease, ivl) {
      // fsrs-rs memory_state_from_sm2: R(ivl, S) = SM2_RETENTION, and D from the ease.
      const stability = (Math.max(ivl, 0.001) * factor) / (Math.pow(SM2_RETENTION, 1 / decay) - 1);
      const w8 = w[8] ?? 0;
      const w9 = w[9] ?? 0;
      const w10 = w[10] ?? 0;
      const gain = Math.exp(w8) * Math.pow(stability, -w9) * Math.expm1((1 - SM2_RETENTION) * w10);
      const difficulty = 11 - (ease / 1000 - 1) / gain;
      return { stability, difficulty: Math.min(10, Math.max(1, difficulty)) };
    },
  };
}
