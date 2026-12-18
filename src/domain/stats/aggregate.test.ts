// TC-148: apply/invert per revlog type, young/mature boundary and introduced count (BR-071,
// AC-IU-035-2; plan IU-035).
import { describe, expect, it } from 'vitest';
import type { DailyStats, RevlogEntry } from '../model/types';
import { APPLY_ROWS } from '../../../tests/scenarios/stats/tables';
import { applyAnswer, emptyStats, introducedIds, invertAnswer, MATURE_DAYS, recompute, revlogDay } from './aggregate';

const DAY = 42;
const DID = 7;

function entry(change: Partial<RevlogEntry>): RevlogEntry {
  return { id: 1_800_000_000_000, cid: 1, ease: 3, ivl: 1, lastIvl: 0, factor: 2500, time: 1000, type: 0, ...change };
}

describe('TC-148 apply and invert (BR-071)', () => {
  it('the mature boundary is 21 days', () => {
    expect(MATURE_DAYS).toBe(21);
  });

  it.each(APPLY_ROWS)('$why', ({ entry: e, introduced, expected }) => {
    const fact = { day: DAY, did: DID, entry: entry(e), introduced: introduced ?? false };
    const created = applyAnswer(undefined, fact);
    expect(created).toEqual({ ...emptyStats(DAY, DID), ...expected });
    expect(invertAnswer(created, fact)).toBeUndefined();

    const before: DailyStats = {
      ...emptyStats(DAY, DID),
      count: 10,
      timeMs: 50_000,
      byType: [2, 5, 1, 1, 1],
      again: 3,
      youngCorrect: 2,
      youngTotal: 3,
      matureCorrect: 1,
      matureTotal: 2,
      introduced: 2,
      extra: { kept: true },
    };
    const after = applyAnswer(before, fact);
    expect(after).not.toEqual(before);
    expect(invertAnswer(after, fact)).toEqual(before);
    expect(before.count).toBe(10); // not mutated
  });

  it('rejects a fact for another day or deck', () => {
    const fact = { day: DAY, did: DID, entry: entry({}), introduced: false };
    expect(() => applyAnswer(emptyStats(DAY + 1, DID), fact)).toThrow();
    expect(() => invertAnswer(emptyStats(DAY, DID + 1), fact)).toThrow();
  });

  it('introducedIds: the first answer of a card, and again after a reset to new', () => {
    const log = [
      entry({ id: 1, type: 0, ease: 1 }),
      entry({ id: 2, type: 0, ease: 3 }),
      entry({ id: 3, type: 1, ease: 3 }),
      entry({ id: 4, type: 4, ease: 0, ivl: 0 }), // reset to new
      entry({ id: 5, type: 0, ease: 3 }),
      entry({ id: 6, cid: 2, type: 1, ease: 3 }), // card 2 never answered as new in this log
    ];
    expect([...introducedIds(log)].sort()).toEqual([1, 5]);
  });

  it('recompute groups answers by day and deck', () => {
    const dayOf = (ms: number) => Math.floor(ms / 1000);
    const deckOf = (cid: number) => (cid === 99 ? undefined : cid * 10);
    const log = [
      entry({ id: 1000, cid: 1, type: 0, ease: 3, time: 1 }),
      entry({ id: 1500, cid: 1, type: 0, ease: 3, time: 2 }),
      entry({ id: 2000, cid: 2, type: 1, ease: 1, lastIvl: 30, time: 4 }),
      entry({ id: 2500, cid: 99, type: 1, ease: 3 }), // deleted card: skipped
    ];
    expect(recompute(log, deckOf, dayOf)).toEqual([
      { ...emptyStats(1, 10), count: 2, timeMs: 3, byType: [2, 0, 0, 0, 0], introduced: 1 },
      { ...emptyStats(2, 20), count: 1, timeMs: 4, byType: [0, 1, 0, 0, 0], again: 1, matureTotal: 1 },
    ]);
  });

  it('revlogDay follows BR-010 with the creation offset for crt', () => {
    // crt 2027-01-10 04:00 Berlin; an answer at 2027-01-11 03:59 Berlin is still day 0
    const config = { crt: 1799550000, rollover: 4, creationOffset: -60 };
    expect(revlogDay(1799636340000, config, -60)).toBe(0);
    expect(revlogDay(1799636400000, config, -60)).toBe(1);
    expect(revlogDay(1799636400000, { crt: 1799550000, rollover: 4 }, -60)).toBe(1);
  });
});
