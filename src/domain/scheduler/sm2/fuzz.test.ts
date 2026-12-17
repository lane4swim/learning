// TC-026: fuzz ranges per interval band and determinism per (card id, reps) (BR-034, FR-088).
import { describe, expect, it } from 'vitest';
import { card, ctx, reviewCard, seededCtx } from '../../../../tests/scenarios/sched/fixtures';
import { answer } from '../answer';
import { fuzzDelta, fuzzInterval, fuzzRandom } from './fuzz';

describe('TC-026 fuzz bands (BR-034)', () => {
  it.each([
    { ivl: 2, delta: 0, why: 'under 2.5 days: no fuzz' },
    { ivl: 3, delta: 1, why: '2.5–7 d: ±15 % = 0.45, at least ±1 day' },
    { ivl: 6, delta: 1, why: '2.5–7 d: ±15 % = 0.9, at least ±1 day' },
    { ivl: 7, delta: 1, why: '7–20 d: ±10 % = 0.7, at least ±1 day' },
    { ivl: 15, delta: 1.5, why: '7–20 d: ±10 %' },
    { ivl: 20, delta: 2, why: '7–20 d: ±10 % (20 belongs to this band)' },
    { ivl: 40, delta: 2, why: '> 20 d: ±5 %' },
    { ivl: 1000, delta: 50, why: '> 20 d: ±5 %' },
  ])('$why', ({ ivl, delta }) => {
    expect(fuzzDelta(ivl)).toBeCloseTo(delta, 10);
  });

  it('keeps every fuzzed interval inside [ivl − delta, ivl + delta], rounded', () => {
    for (let ivl = 1; ivl <= 400; ivl += 1) {
      const delta = fuzzDelta(ivl);
      for (const r of [0, 0.1, 0.5, 0.9, 0.999_999]) {
        const fuzzed = fuzzInterval(ivl, r, 1, 36_500);
        expect(fuzzed).toBeGreaterThanOrEqual(Math.round(ivl - delta));
        expect(fuzzed).toBeLessThanOrEqual(Math.round(ivl + delta));
      }
    }
  });

  it('reaches both ends of the range', () => {
    expect(fuzzInterval(100, 0, 1, 36_500)).toBe(95);
    expect(fuzzInterval(100, 0.999_999, 1, 36_500)).toBe(105);
    expect(fuzzInterval(100, 0.5, 1, 36_500)).toBe(100);
  });

  it('stays within [minimum, maxIvl]', () => {
    expect(fuzzInterval(10, 0, 11, 36_500)).toBe(11);
    expect(fuzzInterval(10, 0.999_999, 1, 10)).toBe(10);
  });

  it('keeps Hard < Good < Easy after fuzz', () => {
    for (let ivl = 1; ivl <= 60; ivl += 1) {
      for (const r of [0, 0.3, 0.7, 0.999_999]) {
        const c = reviewCard({ ivl, factor: 1300 });
        const options = ctx({ fuzz: () => r });
        const hard = answer(c, 2, options).card.ivl;
        const good = answer(c, 3, options).card.ivl;
        const easy = answer(c, 4, options).card.ivl;
        expect(good).toBeGreaterThan(hard);
        expect(easy).toBeGreaterThan(good);
      }
    }
  });
});

describe('TC-026 fuzz determinism (BR-034, FR-088)', () => {
  it('returns the same value for the same (card id, reps) and a value in [0, 1)', () => {
    for (let reps = 0; reps < 50; reps += 1) {
      const r = fuzzRandom(1_700_000_000_123, reps);
      expect(r).toBe(fuzzRandom(1_700_000_000_123, reps));
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(1);
    }
  });

  it('varies with card id and reps', () => {
    const values = new Set<number>();
    for (let reps = 0; reps < 20; reps += 1) values.add(fuzzRandom(42, reps));
    for (let id = 0; id < 20; id += 1) values.add(fuzzRandom(1_700_000_000_000 + id, 7));
    expect(values.size).toBe(40);
  });

  it('spreads values over [0, 1)', () => {
    const buckets = [0, 0, 0, 0];
    for (let id = 0; id < 4000; id += 1) {
      const bucket = Math.floor(fuzzRandom(1_700_000_000_000 + id, 3) * 4);
      buckets[bucket] = (buckets[bucket] ?? 0) + 1;
    }
    for (const count of buckets) expect(count).toBeGreaterThan(800);
  });

  it('AC-IU-021-3: the same card and reps answered twice give the same interval, inside the band', () => {
    const options = seededCtx();
    const c = reviewCard({ ivl: 40, reps: 9 });
    const first = answer(c, 3, options).card.ivl;
    expect(answer(c, 3, options).card.ivl).toBe(first);
    expect(first).toBeGreaterThanOrEqual(Math.round(100 - 5));
    expect(first).toBeLessThanOrEqual(Math.round(100 + 5));
  });

  it('does not fuzz learning steps', () => {
    const a = answer(card(), 3, ctx({ fuzz: () => 0 }));
    const b = answer(card(), 3, ctx({ fuzz: () => 0.999 }));
    expect(a.card).toEqual(b.card);
  });
});
