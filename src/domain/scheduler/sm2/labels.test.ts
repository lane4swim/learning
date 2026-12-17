// TC-154: interval labels equal the intervals actually applied (BR-034; plan IU-021).
import { describe, expect, it } from 'vitest';
import { card, ctx, NOW_S, preset, reviewCard, seededCtx, TODAY } from '../../../../tests/scenarios/sched/fixtures';
import { answer, nextIntervals, type Interval } from '../answer';

/** The interval a result card was scheduled with, read from its due. */
function applied(after: { queue: number; due: number }): Interval {
  if (after.queue === 1) return { unit: 'seconds', value: after.due - NOW_S };
  return { unit: 'days', value: after.due - TODAY };
}

const cards = [
  { name: 'new card', card: card() },
  { name: 'learning, step 0', card: card({ type: 1, queue: 1, left: 2002, reps: 1 }) },
  { name: 'learning, last step', card: card({ type: 1, queue: 1, left: 1001, reps: 2 }) },
  { name: 'review, on time', card: reviewCard({ ivl: 30, reps: 11 }) },
  { name: 'review, late', card: reviewCard({ ivl: 90, due: TODAY - 9, reps: 14 }) },
  { name: 'review, short interval', card: reviewCard({ ivl: 2, reps: 3 }) },
  { name: 'relearning', card: reviewCard({ type: 3, queue: 1, ivl: 4, left: 1001 }) },
];

describe('TC-154 nextIntervals (AC-IU-021-6)', () => {
  it.each(cards)('labels equal the applied intervals: $name', ({ card: before }) => {
    const options = seededCtx();
    const labels = nextIntervals(before, options);
    expect(labels).toHaveLength(4);
    for (const rating of [1, 2, 3, 4] as const) {
      const result = answer(before, rating, options);
      expect(labels[rating - 1]).toEqual(result.interval);
      expect(result.interval).toEqual(applied(result.card));
    }
  });

  it('reports a 1-day learning step in days', () => {
    const p = preset({ new: { delays: [1440] } });
    expect(nextIntervals(card(), ctx({ preset: p }))[0]).toEqual({ unit: 'days', value: 1 });
  });

  it('labels a leech that gets suspended with the interval it was given', () => {
    const p = preset({ lapse: { leechAction: 0 } });
    const before = reviewCard({ lapses: 7 });
    expect(nextIntervals(before, ctx({ preset: p }))[0]).toEqual({ unit: 'seconds', value: 600 });
  });
});
