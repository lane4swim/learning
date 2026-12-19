// Panels of stats.get (FR-105…FR-108, BR-071): daily sums from the aggregates and card buckets.
// Plan IU-048.
import { describe, expect, it } from 'vitest';
import type { Card, DailyStats } from '../model/types';
import { emptyStats } from './aggregate';
import { cardPanels, dailyPanels, HEATMAP_DAYS, RANGE_DAYS } from './panels';

function stats(day: number, did: number, patch: Partial<DailyStats>): DailyStats {
  return { ...emptyStats(day, did), ...patch };
}

function card(patch: Partial<Card>): Card {
  return {
    id: 1,
    nid: 1,
    did: 1,
    ord: 0,
    mod: 0,
    type: 0,
    queue: 0,
    due: 0,
    ivl: 0,
    factor: 0,
    reps: 0,
    lapses: 0,
    left: 0,
    odue: 0,
    odid: 0,
    flags: 0,
    ...patch,
  };
}

describe('dailyPanels', () => {
  const today = 100;
  const records = [
    stats(100, 1, {
      count: 5,
      timeMs: 50_000,
      again: 1,
      introduced: 2,
      byType: [2, 3, 0, 0, 0],
      youngCorrect: 1,
      youngTotal: 2,
      matureCorrect: 1,
      matureTotal: 1,
    }),
    stats(100, 2, { count: 1, timeMs: 4_000, byType: [0, 1, 0, 0, 0], matureCorrect: 1, matureTotal: 1 }),
    stats(99, 1, { count: 3, timeMs: 9_000, byType: [0, 2, 1, 0, 0] }),
    stats(70, 1, { count: 7, byType: [0, 7, 0, 0, 0] }),
    stats(101, 1, { count: 9 }),
  ];

  it('sums today over the scope decks', () => {
    expect(dailyPanels(records, today, '1m').today).toEqual({
      studied: 6,
      timeMs: 54_000,
      again: 1,
      introduced: 2,
      youngCorrect: 1,
      youngTotal: 2,
      matureCorrect: 2,
      matureTotal: 2,
    });
  });

  it('lists reviews per day for the range, oldest first, by type', () => {
    const { reviews } = dailyPanels(records, today, '1m');
    expect(reviews).toHaveLength(RANGE_DAYS['1m']);
    expect(reviews.at(-1)).toEqual({ offset: 0, count: 6, timeMs: 54_000, byType: [2, 4, 0, 0, 0] });
    expect(reviews.at(-2)).toEqual({ offset: -1, count: 3, timeMs: 9_000, byType: [0, 2, 1, 0, 0] });
    expect(reviews[0]?.offset).toBe(-29);
    // Day 70 is 30 days ago: outside the one-month range, inside three months.
    expect(reviews.reduce((n, r) => n + r.count, 0)).toBe(9);
    expect(dailyPanels(records, today, '3m').reviews.reduce((n, r) => n + r.count, 0)).toBe(16);
  });

  it('fills a one-year heatmap and ignores future days', () => {
    const { heatmap } = dailyPanels(records, today, '1m');
    expect(heatmap).toHaveLength(HEATMAP_DAYS);
    expect(heatmap.at(-1)).toBe(6);
    expect(heatmap.at(-31)).toBe(7);
    expect(heatmap.reduce((a, b) => a + b, 0)).toBe(16);
  });
});

describe('cardPanels', () => {
  const today = 100;
  const cards = [
    card({ id: 1, type: 0, queue: 0 }),
    card({ id: 2, type: 1, queue: 1, due: 1_700_000_000 }),
    card({ id: 3, type: 2, queue: 2, due: 100, ivl: 5, factor: 2500 }),
    card({ id: 4, type: 2, queue: 2, due: 95, ivl: 30, factor: 2100 }),
    card({ id: 5, type: 2, queue: 2, due: 110, ivl: 400, fsrs: { s: 300, d: 10 } }),
    card({ id: 6, type: 3, queue: 3, due: 101, ivl: 1, factor: 1300 }),
    card({ id: 7, type: 2, queue: -1, due: 102, ivl: 3, factor: 2500 }),
    card({ id: 8, type: 2, queue: -2, due: 103, ivl: 3, factor: 2500 }),
    // A card in a filtered deck: forecast by its original due.
    card({ id: 9, type: 2, queue: 2, did: 50, odid: 1, due: -5, odue: 104, ivl: 21, fsrs: { s: 20, d: 1 } }),
    card({ id: 10, type: 2, queue: 2, due: 200, ivl: 60, factor: 2500 }),
  ];

  it('counts cards by state (suspended and buried first)', () => {
    expect(cardPanels(cards, today, '1m').counts).toEqual({
      new: 1,
      learning: 1,
      relearning: 1,
      young: 1,
      mature: 4,
      suspended: 1,
      buried: 1,
    });
  });

  it('builds the forecast with overdue and learning cards today', () => {
    const { forecast, overdue } = cardPanels(cards, today, '1m');
    expect(forecast).toHaveLength(30);
    expect(forecast[0]).toBe(3); // learning card 2, due card 3, overdue card 4
    expect(forecast[1]).toBe(1); // card 6 (day learning)
    expect(forecast[4]).toBe(1); // card 9 by odue
    expect(forecast[10]).toBe(1); // card 5
    expect(forecast.reduce((a, b) => a + b, 0)).toBe(6); // card 10 is beyond 30 days; 7 and 8 excluded
    expect(overdue).toBe(1);
    expect(cardPanels(cards, today, '1y').forecast[100]).toBe(1);
  });

  it('buckets intervals, SM-2 ease and FSRS difficulty', () => {
    const { intervals, ease, difficulty } = cardPanels(cards, today, '1m');
    const count = (buckets: typeof intervals, from: number) => buckets.find((b) => b.from === from)?.count;
    expect(count(intervals, 4)).toBe(1); // ivl 5
    expect(count(intervals, 21)).toBe(2); // ivl 30 and 21
    expect(count(intervals, 366)).toBe(1);
    expect(count(intervals, 1)).toBe(1); // card 6 (relearning, ivl 1)
    expect(count(intervals, 3)).toBe(2); // suspended and buried review cards keep their intervals
    expect(intervals.reduce((n, b) => n + b.count, 0)).toBe(8);
    expect(count(ease, 240)).toBe(4); // 250 %: cards 3, 7, 8 and 10
    expect(count(ease, 210)).toBe(1); // 210 %
    expect(count(ease, 0)).toBe(1); // 130 %
    expect(ease.reduce((n, b) => n + b.count, 0)).toBe(6); // FSRS cards are in difficulty instead
    expect(difficulty.find((b) => b.from === 90)?.count).toBe(1); // d 10 → 100 %
    expect(difficulty.find((b) => b.from === 0)?.count).toBe(1); // d 1 → 0 %
    expect(difficulty).toHaveLength(10);
  });
});
