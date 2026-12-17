// TC-027: leech tagging and suspension (BR-035; plan IU-021).
import { describe, expect, it } from 'vitest';
import { ctx, preset, reviewCard } from '../../../../tests/scenarios/sched/fixtures';
import { answer } from '../answer';
import { isLeech } from './leech';

describe('TC-027 leech threshold (BR-035)', () => {
  it.each([
    { lapses: 7, fails: 8, leech: false, why: 'below the threshold' },
    { lapses: 8, fails: 8, leech: true, why: 'at the threshold' },
    { lapses: 9, fails: 8, leech: false, why: 'one after the threshold' },
    { lapses: 11, fails: 8, leech: false, why: 'not yet half the threshold after it' },
    { lapses: 12, fails: 8, leech: true, why: 'every ceil(8/2) = 4 lapses after the threshold' },
    { lapses: 16, fails: 8, leech: true, why: 'and again 4 later' },
    { lapses: 5, fails: 5, leech: true, why: 'odd threshold: at 5' },
    { lapses: 8, fails: 5, leech: true, why: 'odd threshold: every ceil(5/2) = 3 after it' },
    { lapses: 7, fails: 5, leech: false, why: 'odd threshold: not in between' },
    { lapses: 1, fails: 1, leech: true, why: 'threshold 1: every lapse' },
    { lapses: 2, fails: 1, leech: true, why: 'threshold 1: every lapse' },
    { lapses: 3, fails: 0, leech: false, why: 'threshold 0 turns leech detection off' },
  ])('$why ($lapses lapses, leechFails $fails)', ({ lapses, fails, leech }) => {
    expect(isLeech(lapses, fails)).toBe(leech);
  });
});

describe('TC-027 leech on answer (BR-035, AC-IU-021-4)', () => {
  it('the lapse that reaches the threshold asks to tag the note; leechAction 1 only tags', () => {
    const result = answer(reviewCard({ lapses: 7 }), 1, ctx());
    expect(result.leech).toBe(true);
    expect(result.card.lapses).toBe(8);
    expect(result.card.queue).toBe(1);
  });

  it('leechAction 0 also suspends the card', () => {
    const p = preset({ lapse: { leechAction: 0 } });
    const result = answer(reviewCard({ lapses: 7 }), 1, ctx({ preset: p }));
    expect(result.leech).toBe(true);
    expect(result.card.queue).toBe(-1);
    expect(result.card.type).toBe(3);
  });

  it('leechAction 0 also suspends a card that has no relearning steps', () => {
    const p = preset({ lapse: { leechAction: 0, delays: [] } });
    const result = answer(reviewCard({ lapses: 7 }), 1, ctx({ preset: p }));
    expect(result.card.queue).toBe(-1);
    expect(result.card.type).toBe(2);
  });

  it('a lapse that is not on the schedule is no leech', () => {
    expect(answer(reviewCard({ lapses: 8 }), 1, ctx()).leech).toBe(false);
  });

  it('only lapses count: Again during relearning is no leech, even at the threshold', () => {
    const relearning = reviewCard({ type: 3, queue: 1, lapses: 8, left: 1001 });
    expect(answer(relearning, 1, ctx()).leech).toBe(false);
  });

  it('other ratings are never leeches', () => {
    for (const rating of [2, 3, 4] as const) {
      expect(answer(reviewCard({ lapses: 7 }), rating, ctx()).leech).toBe(false);
    }
  });
});
