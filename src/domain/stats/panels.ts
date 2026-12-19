// Statistics panels (FR-105…FR-108, SCR-009): pure summing and bucketing for stats.get (IU-048).
// Daily panels come from the aggregates (BR-071), card panels from the card records; nothing here
// reads the revlog.
import type { Card, DailyStats } from '../model/types';
import { MATURE_DAYS } from './aggregate';

export type StatsRange = '1m' | '3m' | '1y';

/** Days covered by the forecast and the reviews panel. The heatmap always covers HEATMAP_DAYS. */
export const RANGE_DAYS: Readonly<Record<StatsRange, number>> = { '1m': 30, '3m': 90, '1y': 365 };
export const HEATMAP_DAYS = 365;

export interface TodayPanel {
  studied: number;
  timeMs: number;
  again: number;
  introduced: number;
  youngCorrect: number;
  youngTotal: number;
  matureCorrect: number;
  matureTotal: number;
}

export interface ReviewDay {
  /** Days relative to today (0 = today, −1 = yesterday). */
  offset: number;
  count: number;
  timeMs: number;
  /** learn, review, relearn, filtered, manual (as DailyStats.byType). */
  byType: [number, number, number, number, number];
}

export interface DailyPanels {
  today: TodayPanel;
  reviews: ReviewDay[];
  /** Answers per day for the HEATMAP_DAYS days ending today, oldest first. */
  heatmap: number[];
}

export interface CardCounts {
  new: number;
  learning: number;
  relearning: number;
  young: number;
  mature: number;
  suspended: number;
  buried: number;
}

export interface Bucket {
  /** Inclusive lower bound. */
  from: number;
  /** Inclusive upper bound; null for the open last bucket. */
  to: number | null;
  count: number;
}

export interface CardPanels {
  /** Cards due per day; index 0 is today and includes overdue cards and today's learning cards. */
  forecast: number[];
  overdue: number;
  counts: CardCounts;
  /** Review intervals in days. */
  intervals: Bucket[];
  /** SM-2 ease in percent (cards without an FSRS memory state). */
  ease: Bucket[];
  /** FSRS difficulty in percent, 0 (easiest) to 100 (hardest). */
  difficulty: Bucket[];
}

const INTERVAL_BOUNDS: ReadonlyArray<readonly [number, number | null]> = [
  [0, 0],
  [1, 1],
  [2, 2],
  [3, 3],
  [4, 7],
  [8, 14],
  [15, 20],
  [21, 30],
  [31, 60],
  [61, 90],
  [91, 180],
  [181, 365],
  [366, null],
];

const EASE_BOUNDS: ReadonlyArray<readonly [number, number | null]> = [
  [0, 149],
  [150, 179],
  [180, 209],
  [210, 239],
  [240, 269],
  [270, 299],
  [300, null],
];

const DIFFICULTY_BOUNDS: ReadonlyArray<readonly [number, number | null]> = Array.from({ length: 10 }, (_, i) => [
  i * 10,
  i === 9 ? 100 : i * 10 + 9,
]);

function emptyBuckets(bounds: ReadonlyArray<readonly [number, number | null]>): Bucket[] {
  return bounds.map(([from, to]) => ({ from, to, count: 0 }));
}

function addTo(buckets: Bucket[], value: number): void {
  const bucket = buckets.find((b) => value >= b.from && (b.to === null || value <= b.to));
  if (bucket) bucket.count += 1;
}

export function emptyToday(): TodayPanel {
  return {
    studied: 0,
    timeMs: 0,
    again: 0,
    introduced: 0,
    youngCorrect: 0,
    youngTotal: 0,
    matureCorrect: 0,
    matureTotal: 0,
  };
}

/** Sums the aggregates of the scope (already filtered by deck) for today, the range and the heatmap. */
export function dailyPanels(records: Iterable<DailyStats>, today: number, range: StatsRange): DailyPanels {
  const days = RANGE_DAYS[range];
  const reviews: ReviewDay[] = Array.from({ length: days }, (_, i) => ({
    offset: i - days + 1,
    count: 0,
    timeMs: 0,
    byType: [0, 0, 0, 0, 0],
  }));
  const heatmap = new Array<number>(HEATMAP_DAYS).fill(0);
  const sum = emptyToday();
  for (const record of records) {
    const offset = record.day - today;
    if (offset > 0) continue;
    if (offset === 0) {
      sum.studied += record.count;
      sum.timeMs += record.timeMs;
      sum.again += record.again;
      sum.introduced += record.introduced;
      sum.youngCorrect += record.youngCorrect;
      sum.youngTotal += record.youngTotal;
      sum.matureCorrect += record.matureCorrect;
      sum.matureTotal += record.matureTotal;
    }
    const review = reviews[offset + days - 1];
    if (review) {
      review.count += record.count;
      review.timeMs += record.timeMs;
      record.byType.forEach((n, slot) => {
        review.byType[slot] = (review.byType[slot] ?? 0) + n;
      });
    }
    const index = offset + HEATMAP_DAYS - 1;
    if (index >= 0) heatmap[index] = (heatmap[index] ?? 0) + record.count;
  }
  return { today: sum, reviews, heatmap };
}

/** The card panels over the scope's cards; `today` is the scheduler day (BR-010). */
export function cardPanels(cards: Iterable<Card>, today: number, range: StatsRange): CardPanels {
  const days = RANGE_DAYS[range];
  const forecast = new Array<number>(days).fill(0);
  let overdue = 0;
  const counts: CardCounts = { new: 0, learning: 0, relearning: 0, young: 0, mature: 0, suspended: 0, buried: 0 };
  const intervals = emptyBuckets(INTERVAL_BOUNDS);
  const ease = emptyBuckets(EASE_BOUNDS);
  const difficulty = emptyBuckets(DIFFICULTY_BOUNDS);
  for (const card of cards) {
    if (card.queue === -1) counts.suspended += 1;
    else if (card.queue === -2 || card.queue === -3) counts.buried += 1;
    else if (card.type === 0) counts.new += 1;
    else if (card.type === 1) counts.learning += 1;
    else if (card.type === 3) counts.relearning += 1;
    else if (card.ivl >= MATURE_DAYS) counts.mature += 1;
    else counts.young += 1;

    if (card.queue === 1) {
      forecast[0] = (forecast[0] ?? 0) + 1;
    } else if (card.queue === 2 || card.queue === 3) {
      const due = card.odid !== 0 && card.odue !== 0 ? card.odue : card.due;
      const offset = due - today;
      if (offset < 0) overdue += 1;
      const index = Math.max(0, offset);
      if (index < days) forecast[index] = (forecast[index] ?? 0) + 1;
    }

    if ((card.type === 2 || card.type === 3) && card.ivl > 0) {
      addTo(intervals, card.ivl);
      if (card.fsrs) addTo(difficulty, Math.round(((card.fsrs.d - 1) / 9) * 100));
      else if (card.factor > 0) addTo(ease, Math.round(card.factor / 10));
    }
  }
  return { forecast, overdue, counts, intervals, ease, difficulty };
}
