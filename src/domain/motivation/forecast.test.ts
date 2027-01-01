// TC-255 (FR-142, BR-075): retrievability and the expected number of remembered cards.
import { describe, expect, it } from 'vitest';
import type { Card } from '../model/types';
import { expectedRemembered, isStudied, retrievability } from './forecast';

const card = (patch: Partial<Card>): Card => ({
  id: 1,
  nid: 1,
  did: 1,
  ord: 0,
  mod: 0,
  type: 2,
  queue: 2,
  due: 100,
  ivl: 10,
  factor: 2500,
  reps: 3,
  lapses: 0,
  left: 0,
  odue: 0,
  odid: 0,
  flags: 0,
  ...patch,
});

/** FSRS-6 forgetting curve, written out independently. */
const curve = (t: number, s: number, w20: number): number => {
  const decay = -w20;
  const factor = 0.9 ** (1 / decay) - 1;
  return (1 + (factor * t) / s) ** decay;
};

describe('retrievability', () => {
  it('follows the FSRS-6 curve with the memory state and the preset decay', () => {
    // Last review on day 90 (due 100 − ivl 10); today 95 → 5 days elapsed, + 30 days horizon.
    const c = card({ fsrs: { s: 12, d: 5 } });
    expect(retrievability(c, 0.2, 95, 30)).toBeCloseTo(curve(35, 12, 0.2), 12);
    expect(retrievability(c, 0.2, 95, 0)).toBeCloseTo(curve(5, 12, 0.2), 12);
  });

  it('is 0.9 after one stability, by definition of S', () => {
    expect(retrievability(card({ fsrs: { s: 20, d: 5 }, due: 120, ivl: 20 }), 0.5, 100, 20)).toBeCloseTo(0.9, 12);
  });

  it('falls back to S = interval and decay 0.5 for SM-2 cards', () => {
    expect(retrievability(card({ ivl: 10, due: 100 }), 0.1542, 95, 30)).toBeCloseTo(curve(35, 10, 0.5), 12);
  });

  it('counts learning cards from today with at least one day of stability', () => {
    expect(retrievability(card({ type: 1, queue: 1, due: 1_700_000_000, ivl: 0 }), 0.5, 95, 30)).toBeCloseTo(
      curve(30, 1, 0.5),
      12,
    );
  });

  it('never uses a negative elapsed time (reviewed ahead)', () => {
    expect(retrievability(card({ due: 200, ivl: 10 }), 0.5, 95, 0)).toBe(1);
  });
});

describe('isStudied / expectedRemembered', () => {
  it('excludes new and suspended cards, including buried new cards', () => {
    expect(isStudied(card({ type: 0, queue: 0 }))).toBe(false);
    expect(isStudied(card({ type: 0, queue: -2 }))).toBe(false);
    expect(isStudied(card({ queue: -1 }))).toBe(false);
    expect(isStudied(card({ queue: -3 }))).toBe(true);
    expect(isStudied(card({ type: 3, queue: 1 }))).toBe(true);
  });

  it('sums the retrievabilities of the studied cards', () => {
    const cards = [
      card({ id: 1, fsrs: { s: 12, d: 5 } }),
      card({ id: 2, ivl: 10, due: 100 }),
      card({ id: 3, type: 0, queue: 0 }),
      card({ id: 4, queue: -1 }),
    ];
    const r = expectedRemembered(cards, () => 0.2, 95, 30);
    expect(r).toEqual({
      studied: 2,
      days: 30,
      today: Math.round(curve(5, 12, 0.2) + curve(5, 10, 0.5)),
      inDays: Math.round(curve(35, 12, 0.2) + curve(35, 10, 0.5)),
    });
  });
});
