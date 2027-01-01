// TC-252 (FR-139, BR-073): streak runs, rest days, pauses and the best run.
import { describe, expect, it } from 'vitest';
import { computeStreak, REST_MAX, type Pause } from './streak';

const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('computeStreak', () => {
  it('is empty without counted days', () => {
    expect(computeStreak([], [], 100)).toEqual({ current: 0, best: 0, restDays: 0, paused: false });
  });

  it('counts a run of consecutive days up to today', () => {
    expect(computeStreak(range(95, 100), [], 100)).toMatchObject({ current: 6, best: 6, restDays: 0 });
  });

  it('does not end the run because today has no answer yet', () => {
    expect(computeStreak(range(95, 99), [], 100)).toMatchObject({ current: 5, best: 5 });
  });

  it('ends the run at a missed day without rest days', () => {
    expect(computeStreak([90, 91, 92, 94, 95], [], 95)).toMatchObject({ current: 2, best: 3, restDays: 0 });
  });

  it('earns a rest day on every 7th counted day and uses it for a missed day', () => {
    const days = [...range(1, 7), ...range(9, 10)];
    expect(computeStreak(range(1, 7), [], 7)).toMatchObject({ current: 7, restDays: 1 });
    expect(computeStreak(days, [], 10)).toMatchObject({ current: 9, best: 9, restDays: 0 });
  });

  it('banks at most two rest days', () => {
    expect(computeStreak(range(1, 28), [], 28)).toMatchObject({ current: 28, restDays: REST_MAX });
  });

  it('empties the bank when a run ends', () => {
    // 7 days (1 rest day), two missed days: the first uses the rest day, the second ends the run.
    expect(computeStreak([...range(1, 7), 10, 11], [], 11)).toMatchObject({ current: 2, best: 7, restDays: 0 });
  });

  it('skips paused days without answers: they neither count, break nor earn (D-82)', () => {
    const pauses: Pause[] = [{ from: 4, to: 10 }];
    expect(computeStreak([1, 2, 3, 10, 11], pauses, 11)).toMatchObject({ current: 5, best: 5, paused: false });
  });

  it('counts studied days inside a pause like any other day (D-82)', () => {
    const pauses: Pause[] = [{ from: 4, to: 10 }];
    expect(computeStreak([1, 2, 3, 5, 10], pauses, 10)).toMatchObject({ current: 5 });
    // A pause from today keeps today's answers: 7 counted days, the 7th earns a rest day.
    expect(computeStreak([1, 2, 3, 4, 5, 6, 7], [{ from: 7 }], 7)).toEqual({
      current: 7,
      best: 7,
      restDays: 1,
      paused: true,
    });
  });

  it('reports an open pause and keeps the run while it lasts', () => {
    const streak = computeStreak([1, 2, 3], [{ from: 4 }], 30);
    expect(streak).toEqual({ current: 3, best: 3, restDays: 0, paused: true });
  });

  it('accepts unsorted and repeated days', () => {
    expect(computeStreak([3, 1, 2, 2], [], 3)).toMatchObject({ current: 3 });
  });

  it('keeps its invariants on random histories (against a day-by-day simulation)', () => {
    let seed = 7;
    const random = (): number => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    for (let round = 0; round < 300; round += 1) {
      const today = Math.floor(random() * 120);
      const density = random();
      const counted = range(0, today).filter(() => random() < density);
      const pauseAt = random() < 0.5 ? Math.floor(random() * 120) : null;
      const pauses: Pause[] = pauseAt === null ? [] : [{ from: pauseAt, to: pauseAt + 5 }];
      const streak = computeStreak(counted, pauses, today);
      // Reference: a plain day-by-day loop with explicit state.
      let run = 0;
      let bank = 0;
      let best = 0;
      for (let day = counted[0] ?? today + 1; day <= today; day += 1) {
        const paused = pauses.some((p) => day >= p.from && (p.to === undefined || day < p.to));
        if (!counted.includes(day) && paused) continue;
        if (counted.includes(day)) {
          run += 1;
          if (run % 7 === 0) bank = Math.min(REST_MAX, bank + 1);
          best = Math.max(best, run);
        } else if (day === today) {
          continue;
        } else if (bank > 0) {
          bank -= 1;
        } else {
          run = 0;
          bank = 0;
        }
      }
      expect(streak).toMatchObject({ current: run, best, restDays: bank });
      expect(streak.current).toBeLessThanOrEqual(streak.best);
      expect(streak.restDays).toBeLessThanOrEqual(REST_MAX);
    }
  });
});
