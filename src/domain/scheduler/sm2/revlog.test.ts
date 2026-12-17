// TC-153: revlog entries (BR-036; plan IU-021).
import { describe, expect, it } from 'vitest';
import { card, ctx, NOW, preset, reviewCard } from '../../../../tests/scenarios/sched/fixtures';
import { answer } from '../answer';

describe('TC-153 revlog (BR-036, AC-IU-021-5)', () => {
  it('records id = answer time (ms), card id and rating', () => {
    const { revlog } = answer(reviewCard(), 3, ctx());
    expect(revlog).toMatchObject({ id: NOW, cid: reviewCard().id, ease: 3 });
  });

  it.each([
    { before: card(), type: 0, why: 'new card: learning' },
    { before: card({ type: 1, queue: 1, left: 1001 }), type: 0, why: 'learning card: learning' },
    { before: card({ type: 1, queue: 3, left: 1001 }), type: 0, why: 'interday learning card: learning' },
    { before: reviewCard(), type: 1, why: 'review card: review' },
    { before: reviewCard({ type: 3, queue: 1, left: 1001 }), type: 2, why: 'relearning card: relearning' },
  ])('type by the state before the answer: $why', ({ before, type }) => {
    for (const rating of [1, 2, 3, 4] as const) {
      expect(answer(before, rating, ctx()).revlog.type).toBe(type);
    }
  });

  it('writes intraday intervals as −seconds and day intervals as days', () => {
    expect(answer(card(), 3, ctx()).revlog.ivl).toBe(-600);
    expect(answer(card(), 4, ctx()).revlog.ivl).toBe(4);
    const daySteps = preset({ new: { delays: [2880] } });
    expect(answer(card(), 1, ctx({ preset: daySteps })).revlog.ivl).toBe(2);
  });

  it('lastIvl: 0 for a new card, −seconds of the current step while learning, days for a review', () => {
    expect(answer(card(), 3, ctx()).revlog.lastIvl).toBe(0);
    expect(answer(card({ type: 1, queue: 1, left: 1001 }), 3, ctx()).revlog.lastIvl).toBe(-600);
    expect(answer(reviewCard({ ivl: 17 }), 3, ctx()).revlog.lastIvl).toBe(17);
    const daySteps = preset({ new: { delays: [1, 2880] } });
    expect(answer(card({ type: 1, queue: 3, left: 1001 }), 3, ctx({ preset: daySteps })).revlog.lastIvl).toBe(2);
  });

  it('factor is the ease after the answer', () => {
    expect(answer(reviewCard(), 2, ctx()).revlog.factor).toBe(2350);
    expect(answer(reviewCard(), 4, ctx()).revlog.factor).toBe(2650);
    expect(answer(reviewCard(), 1, ctx()).revlog.factor).toBe(2300);
    expect(answer(card(), 3, ctx()).revlog.factor).toBe(0);
  });

  it.each([
    { timeMs: 5000, maxTaken: 60, time: 5000, why: 'under the cap' },
    { timeMs: 75_000, maxTaken: 60, time: 60_000, why: 'capped at maxTaken · 1000' },
    { timeMs: 30_000, maxTaken: 20, time: 20_000, why: 'custom maxTaken' },
    { timeMs: 1234.6, maxTaken: 60, time: 1235, why: 'whole milliseconds' },
    { timeMs: -5, maxTaken: 60, time: 0, why: 'never negative' },
  ])('time: $why', ({ timeMs, maxTaken, time }) => {
    expect(answer(reviewCard(), 3, ctx({ timeMs, preset: preset({ maxTaken }) })).revlog.time).toBe(time);
  });
});
