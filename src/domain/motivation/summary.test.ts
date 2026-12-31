// TC-253 part 1 (FR-140, BR-074): the session summary from the session's revlog entries.
import { describe, expect, it } from 'vitest';
import type { RevlogEntry } from '../model/types';
import { sessionSummary } from './summary';

let next = 1_000;
const entry = (cid: number, patch: Partial<RevlogEntry>): RevlogEntry => ({
  id: (next += 1),
  cid,
  ease: 3,
  ivl: 1,
  lastIvl: 0,
  factor: 2500,
  time: 4_000,
  type: 1,
  ...patch,
});

describe('sessionSummary', () => {
  it('counts answers, time and review retention', () => {
    const summary = sessionSummary([
      entry(1, { type: 1, ease: 3, ivl: 10, lastIvl: 4 }),
      entry(2, { type: 1, ease: 1, ivl: -600, lastIvl: 8 }),
      entry(3, { type: 0, ease: 3, ivl: -600, lastIvl: 0, time: 2_000 }),
      entry(4, { type: 1, ease: 4, ivl: 30, lastIvl: 12 }),
    ]);
    expect(summary).toMatchObject({ answers: 4, timeMs: 14_000, reviewAnswers: 3, reviewCorrect: 2 });
  });

  it('sums the interval gain per card from its first to its last entry', () => {
    const summary = sessionSummary([
      entry(1, { type: 1, ease: 3, ivl: 10, lastIvl: 4 }), // +6
      entry(2, { type: 0, ease: 3, ivl: -600, lastIvl: -60 }),
      entry(2, { type: 0, ease: 3, ivl: 1, lastIvl: -600 }), // learning → 1 day: +1
      entry(3, { type: 1, ease: 1, ivl: -600, lastIvl: 20 }), // lapse, still learning: 0
      entry(4, { type: 1, ease: 1, ivl: -600, lastIvl: 20 }),
      entry(4, { type: 2, ease: 3, ivl: 2, lastIvl: -600 }), // relearned to 2 days from 20: 0
    ]);
    expect(summary.intervalGainDays).toBe(7);
  });

  it('skips manual entries and non-answers', () => {
    const summary = sessionSummary([
      entry(1, { type: 4, ease: 0, ivl: 30, lastIvl: 0 }),
      entry(2, { type: 5, ease: 0, ivl: 9, lastIvl: 3 }),
      entry(3, { type: 1, ease: 2, ivl: 5, lastIvl: 3 }),
    ]);
    expect(summary).toEqual({ answers: 1, timeMs: 4_000, reviewAnswers: 1, reviewCorrect: 1, intervalGainDays: 2 });
  });

  it('is empty for no entries', () => {
    expect(sessionSummary([])).toEqual({
      answers: 0,
      timeMs: 0,
      reviewAnswers: 0,
      reviewCorrect: 0,
      intervalGainDays: 0,
    });
  });
});
