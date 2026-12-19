// TC-249 (FR-087, AS-007, D-37): the optimiser core. Training-set rules, the FSRS-6 forward pass
// against ts-fsrs, the forward-mode gradient against finite differences, parameter bounds, and a
// short run that lowers the loss. Plan IU-039.
import { FSRSAlgorithm, generatorParameters, Rating } from 'ts-fsrs';
import { describe, expect, it } from 'vitest';
import type { RevlogEntry } from '../../../model/types';
import { GRADES } from '../model';
import { DEFAULT_PARAMS } from '../params';
import { PROFILES, simulateProfile } from '../simulate';
import {
  buildTrainingSet,
  clampParams,
  createOptimizer,
  forwardStates,
  lossAndGradient,
  logLoss,
  PARAM_BOUNDS,
  pretrainInitialStability,
  reviewCount,
  type TrainingItem,
} from '.';

const DAY = 86_400_000;
const dayOfMs = (ms: number) => Math.floor(ms / DAY);

function entry(cid: number, day: number, ease: RevlogEntry['ease'], type: RevlogEntry['type'], ivl = 1): RevlogEntry {
  return { id: day * DAY + cid * 1000 + ease, cid, ease, ivl, lastIvl: 0, factor: 0, time: 1000, type };
}

describe('buildTrainingSet', () => {
  it('keeps answers per card in time order with day deltas', () => {
    const set = buildTrainingSet(
      [entry(1, 10, 3, 0), entry(2, 11, 1, 0), entry(1, 13, 3, 1), entry(1, 20, 2, 1), entry(2, 12, 3, 0)],
      dayOfMs,
    );
    expect(set).toEqual([
      { deltas: [0, 3, 7], ratings: [3, 3, 2] },
      { deltas: [0, 1], ratings: [1, 3] },
    ]);
  });

  it('skips manual and rescheduled entries, restarts after a reset, drops histories without a first learning step', () => {
    const set = buildTrainingSet(
      [
        entry(1, 1, 3, 0),
        entry(1, 3, 3, 1),
        entry(1, 4, 0, 4, 0), // reset to new: the history starts again
        entry(1, 5, 1, 0),
        entry(1, 6, 0, 5, 9), // set due date: ignored
        entry(1, 6, 3, 2),
        entry(2, 2, 3, 1), // starts with a review (imported SM-2 history): dropped
        entry(2, 9, 3, 1),
        entry(3, 4, 3, 0), // a single answer gives no prediction but is kept for pretraining
      ],
      dayOfMs,
    );
    expect(set).toEqual([
      { deltas: [0, 1], ratings: [1, 3] },
      { deltas: [0], ratings: [3] },
    ]);
    expect(reviewCount(set)).toBe(1);
  });

  it('counts same-day answers for the state but not as predictions', () => {
    const set = buildTrainingSet([entry(1, 1, 1, 0), entry(1, 1, 3, 0), entry(1, 2, 3, 1)], dayOfMs);
    expect(set).toEqual([{ deltas: [0, 0, 1], ratings: [1, 3, 3] }]);
    expect(reviewCount(set)).toBe(1);
  });
});

function randomParams(seed: number): number[] {
  let a = seed;
  const next = () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
  return DEFAULT_PARAMS.map((v, i) => {
    const [lo, hi] = PARAM_BOUNDS[i] ?? [v, v];
    return Math.min(hi, Math.max(lo, v * (0.6 + 0.8 * next())));
  });
}

describe('forwardStates', () => {
  const item: TrainingItem = { deltas: [0, 0, 1, 3, 0, 8, 20, 1, 40], ratings: [1, 3, 3, 1, 3, 2, 4, 1, 3] };

  for (const seed of [1, 7, 42]) {
    it(`matches ts-fsrs next_state (seed ${String(seed)})`, () => {
      const w = seed === 1 ? [...DEFAULT_PARAMS] : randomParams(seed);
      const fsrs = new FSRSAlgorithm(generatorParameters({ w, enable_short_term: true, enable_fuzz: false }));
      let state: { stability: number; difficulty: number } | null = null;
      const expected: Array<{ s: number; d: number }> = [];
      item.ratings.forEach((g, i) => {
        state = fsrs.next_state(state, item.deltas[i] ?? 0, GRADES[g - 1] ?? Rating.Again);
        expected.push({ s: state.stability, d: state.difficulty });
      });
      const actual = forwardStates(w, item);
      expect(actual).toHaveLength(expected.length);
      actual.forEach((s, i) => {
        expect(s.s).toBeCloseTo(expected[i]?.s ?? 0, 5);
        expect(s.d).toBeCloseTo(expected[i]?.d ?? 0, 5);
      });
    });
  }
});

describe('lossAndGradient', () => {
  const set: TrainingItem[] = [
    { deltas: [0, 1, 3, 9, 1], ratings: [3, 3, 1, 3, 4] },
    { deltas: [0, 0, 2, 5], ratings: [1, 3, 2, 3] },
    { deltas: [0, 4, 12, 30], ratings: [4, 3, 3, 1] },
  ];

  it('equals finite differences of the loss', () => {
    const w = randomParams(3);
    const { loss, count, grad } = lossAndGradient(w, set);
    expect(count).toBe(reviewCount(set));
    expect(loss / count).toBeCloseTo(logLoss(w, set), 10);
    const h = 1e-6;
    for (let i = 0; i < w.length; i += 1) {
      const up = [...w];
      const down = [...w];
      up[i] = (up[i] ?? 0) + h;
      down[i] = (down[i] ?? 0) - h;
      const numeric = ((logLoss(up, set) - logLoss(down, set)) / (2 * h)) * count;
      expect(grad[i], `parameter ${String(i)}`).toBeCloseTo(numeric, 4);
    }
  });
});

describe('clampParams', () => {
  it('keeps every parameter inside the FSRS-6 bounds', () => {
    const wild = DEFAULT_PARAMS.map((_, i) => (i % 2 === 0 ? -100 : 100));
    const clamped = clampParams(wild);
    expect(clamped).toHaveLength(21);
    clamped.forEach((v, i) => {
      const [lo, hi] = PARAM_BOUNDS[i] ?? [0, 0];
      expect(v).toBeGreaterThanOrEqual(lo);
      expect(v).toBeLessThanOrEqual(hi);
    });
  });
});

describe('optimizer', () => {
  it('lowers the loss from the defaults on a DS-04 profile', () => {
    const profile = PROFILES.find((p) => p.name === 'forgetful');
    if (!profile) throw new Error('profile missing');
    const { revlog } = simulateProfile(profile);
    const set = buildTrainingSet(revlog, dayOfMs);
    const initial = pretrainInitialStability(set, [...DEFAULT_PARAMS]);
    const optimizer = createOptimizer(set, initial, { seed: 1, epochs: 2 });
    while (!optimizer.step()) {
      // one batch per call
    }
    expect(optimizer.done).toBe(true);
    expect(logLoss(optimizer.params(), set)).toBeLessThan(logLoss([...DEFAULT_PARAMS], set));
  });
});
