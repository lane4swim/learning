// TC-251 (FR-138, BR-072): the daily goal from today's aggregates and the remaining counts.
import { describe, expect, it } from 'vitest';
import { emptyStats } from '../stats/aggregate';
import type { DailyStats } from '../model/types';
import { dailyGoal, doneToday } from './goal';

const record = (did: number, byType: DailyStats['byType'], introduced: number): DailyStats => ({
  ...emptyStats(10, did),
  count: byType.slice(0, 4).reduce((a, b) => a + b, 0),
  byType,
  introduced,
});

describe('doneToday', () => {
  it('sums learn + relearn, review + filtered and introduced over decks', () => {
    const done = doneToday([record(1, [3, 5, 1, 2, 4], 2), record(2, [1, 0, 0, 1, 0], 1)]);
    expect(done).toEqual({ learn: 5, review: 8, new: 3 });
  });

  it('is zero without records', () => {
    expect(doneToday([])).toEqual({ learn: 0, review: 0, new: 0 });
  });
});

describe('dailyGoal', () => {
  it('gives each dot its share and the goal state while cards remain', () => {
    const goal = dailyGoal({ learn: 1, review: 6, new: 0 }, { learn: 3, review: 2, new: 5 });
    expect(goal.shares).toEqual({ learn: 0.25, review: 0.75, new: 0 });
    expect(goal.state).toBe('goal');
    expect(goal.done).toEqual({ learn: 1, review: 6, new: 0 });
    expect(goal.remaining).toEqual({ learn: 3, review: 2, new: 5 });
  });

  it('is done when nothing remains and something was done; an untouched queue counts as full', () => {
    const goal = dailyGoal({ learn: 0, review: 4, new: 2 }, { learn: 0, review: 0, new: 0 });
    expect(goal.state).toBe('done');
    expect(goal.shares).toEqual({ learn: 1, review: 1, new: 1 });
  });

  it('says nothing was due when all counts are zero', () => {
    const goal = dailyGoal({ learn: 0, review: 0, new: 0 }, { learn: 0, review: 0, new: 0 });
    expect(goal.state).toBe('nothingDue');
    expect(goal.shares).toEqual({ learn: 1, review: 1, new: 1 });
  });

  it('stays a goal when only remaining cards exist', () => {
    expect(dailyGoal({ learn: 0, review: 0, new: 0 }, { learn: 0, review: 1, new: 0 }).state).toBe('goal');
  });
});
