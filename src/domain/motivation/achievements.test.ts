// TC-253 part 2 (FR-143, BR-076): achievement conditions and once-only unlocks.
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, achievedIds, newUnlocks, parseUnlocks, progressOf, type AchievementFacts } from './achievements';

const facts = (patch: Partial<AchievementFacts>): AchievementFacts => ({
  mature: 0,
  bestStreak: 0,
  backupSaved: false,
  ...patch,
});

describe('achievements', () => {
  it('lists the seven ids of BR-076 in display order', () => {
    expect(ACHIEVEMENTS).toEqual([
      'firstMature',
      'mature100',
      'mature1000',
      'streak7',
      'streak30',
      'firstImport',
      'firstBackupFile',
    ]);
  });

  it('derives the conditions from the facts', () => {
    expect(achievedIds(facts({}))).toEqual([]);
    expect(achievedIds(facts({ mature: 1 }))).toEqual(['firstMature']);
    expect(achievedIds(facts({ mature: 100, bestStreak: 7 }))).toEqual(['firstMature', 'mature100', 'streak7']);
    expect(achievedIds(facts({ mature: 1000, bestStreak: 30, backupSaved: true }))).toEqual([
      'firstMature',
      'mature100',
      'mature1000',
      'streak7',
      'streak30',
      'firstBackupFile',
    ]);
  });

  it('unlocks only what is not stored yet, with the given time', () => {
    const stored = { firstMature: 5 };
    expect(newUnlocks(['firstMature', 'mature100'], stored, 99)).toEqual({ mature100: 99 });
    expect(newUnlocks(['firstMature'], stored, 99)).toEqual({});
  });

  it('keeps valid stored unlocks only', () => {
    expect(parseUnlocks({ firstMature: 5, streak7: 'x', unknown: 3, mature100: -1 })).toEqual({ firstMature: 5 });
    expect(parseUnlocks(undefined)).toEqual({});
    expect(parseUnlocks([1])).toEqual({});
  });

  it('reports progress towards counted goals', () => {
    expect(progressOf('mature100', facts({ mature: 42 }))).toEqual({ value: 42, target: 100 });
    expect(progressOf('streak30', facts({ bestStreak: 45 }))).toEqual({ value: 30, target: 30 });
    expect(progressOf('firstImport', facts({}))).toBeUndefined();
  });
});
