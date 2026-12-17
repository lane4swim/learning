// TC-025: ease floor, maxIvl cap, interval modifier (BR-031, BR-032; plan IU-021).
import { describe, expect, it } from 'vitest';
import { ctx, preset, reviewCard, TODAY } from '../../../../tests/scenarios/sched/fixtures';
import { answer } from '../answer';

describe('TC-025 ease floor (BR-032)', () => {
  it.each([
    { factor: 1300, rating: 2 as const, expected: 1300, why: 'Hard at the floor stays at 1.30' },
    { factor: 1400, rating: 2 as const, expected: 1300, why: 'Hard −0.15 from 1.40 stops at 1.30' },
    { factor: 1400, rating: 1 as const, expected: 1300, why: 'a lapse −0.20 from 1.40 stops at 1.30' },
    { factor: 1300, rating: 1 as const, expected: 1300, why: 'a lapse at the floor stays at 1.30' },
  ])('$why', ({ factor, rating, expected }) => {
    expect(answer(reviewCard({ factor }), rating, ctx()).card.factor).toBe(expected);
  });

  it('never goes below 1.30 over many Hard answers', () => {
    let card = reviewCard({ factor: 2500 });
    for (let i = 0; i < 20; i += 1) {
      card = answer({ ...card, due: TODAY }, 2, ctx()).card;
      expect(card.factor).toBeGreaterThanOrEqual(1300);
    }
    expect(card.factor).toBe(1300);
  });
});

describe('TC-025 maxIvl cap (BR-031)', () => {
  const capped = preset({ rev: { maxIvl: 20 } });

  it.each([
    { rating: 2 as const, ivl: 12, why: 'Hard 12 is under the cap' },
    { rating: 3 as const, ivl: 20, why: 'Good 25 is capped at 20' },
    { rating: 4 as const, ivl: 20, why: 'Easy 33 is capped at 20' },
  ])('$why', ({ rating, ivl }) => {
    const { card } = answer(reviewCard(), rating, ctx({ preset: capped }));
    expect(card.ivl).toBe(ivl);
    expect(card.due).toBe(TODAY + ivl);
  });

  it('fuzz never pushes an interval above maxIvl', () => {
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      for (const rating of [2, 3, 4] as const) {
        const { card } = answer(reviewCard({ ivl: 18 }), rating, ctx({ preset: capped, fuzz: () => r }));
        expect(card.ivl).toBeLessThanOrEqual(20);
      }
    }
  });

  it('caps the lapse interval at maxIvl', () => {
    const p = preset({ rev: { maxIvl: 4 }, lapse: { mult: 0.5 } });
    expect(answer(reviewCard(), 1, ctx({ preset: p })).card.ivl).toBe(4);
  });
});

describe('TC-025 interval modifier rev.ivlFct (BR-031)', () => {
  const fct = preset({ rev: { ivlFct: 0.8 } });

  it.each([
    { rating: 2 as const, ivl: 11, why: 'Hard 10 · 1.2 · 0.8 = 9.6, at least ivl + 1 = 11' },
    { rating: 3 as const, ivl: 20, why: 'Good 10 · 2.5 · 0.8 = 20' },
    { rating: 4 as const, ivl: 26, why: 'Easy 10 · 2.5 · 1.3 · 0.8 = 26' },
  ])('$why', ({ rating, ivl }) => {
    expect(answer(reviewCard(), rating, ctx({ preset: fct })).card.ivl).toBe(ivl);
  });

  it('hardFactor 1.0: Hard keeps the interval (no ivl + 1 minimum)', () => {
    const p = preset({ rev: { hardFactor: 1 } });
    expect(answer(reviewCard(), 2, ctx({ preset: p })).card.ivl).toBe(10);
  });

  it('every interval is at least 1 day', () => {
    const p = preset({ rev: { ivlFct: 0.01, hardFactor: 0.5 } });
    expect(answer(reviewCard({ ivl: 1 }), 2, ctx({ preset: p })).card.ivl).toBe(1);
  });
});
