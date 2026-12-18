// TC-034: day number across rollover hours and DST (BR-010, FR-089, AC-IU-020-1; plan IU-020).
// Offsets are injected (minutes west of UTC, as Date#getTimezoneOffset() returns them); the
// expected values were computed independently with Python's zoneinfo and Anki's rule
// (calendar days between the creation date and the scheduler day of `now`).
import { describe, expect, it } from 'vitest';
import { dayNumber, nextDayStart, schedDay } from './day';

const ROWS = [
  {
    why: 'Berlin: creation day, just after crt',
    crt: 1799550000,
    creationOffset: -60,
    nowMs: 1799550000000,
    offset: -60,
    rollover: 4,
    today: 0,
  },
  {
    why: 'Berlin: 03:59 next calendar day is still day 0',
    crt: 1799550000,
    creationOffset: -60,
    nowMs: 1799636340000,
    offset: -60,
    rollover: 4,
    today: 0,
  },
  {
    why: 'Berlin: 04:00 next day starts day 1',
    crt: 1799550000,
    creationOffset: -60,
    nowMs: 1799636400000,
    offset: -60,
    rollover: 4,
    today: 1,
  },
  {
    why: 'Berlin: 23:59 on the creation day',
    crt: 1799550000,
    creationOffset: -60,
    nowMs: 1799621940000,
    offset: -60,
    rollover: 4,
    today: 0,
  },
  {
    why: 'Berlin: before DST start (CET)',
    crt: 1799550000,
    creationOffset: -60,
    nowMs: 1806193800000,
    offset: -60,
    rollover: 4,
    today: 76,
  },
  {
    why: 'Berlin: 03:59 CEST on DST start day, before rollover',
    crt: 1799550000,
    creationOffset: -60,
    nowMs: 1806199140000,
    offset: -120,
    rollover: 4,
    today: 76,
  },
  {
    why: 'Berlin: 04:00 CEST on DST start day',
    crt: 1799550000,
    creationOffset: -60,
    nowMs: 1806199200000,
    offset: -120,
    rollover: 4,
    today: 77,
  },
  {
    why: 'Berlin: 03:59 CET after DST end',
    crt: 1799550000,
    creationOffset: -60,
    nowMs: 1824951540000,
    offset: -60,
    rollover: 4,
    today: 293,
  },
  {
    why: 'Berlin: 04:00 CET after DST end',
    crt: 1799550000,
    creationOffset: -60,
    nowMs: 1824951600000,
    offset: -60,
    rollover: 4,
    today: 294,
  },
  {
    why: 'Berlin: created in summer, 03:59 winter',
    crt: 1814407200,
    creationOffset: -120,
    nowMs: 1827629940000,
    offset: -60,
    rollover: 4,
    today: 152,
  },
  {
    why: 'Berlin: created in summer, 04:00 winter',
    crt: 1814407200,
    creationOffset: -120,
    nowMs: 1827630000000,
    offset: -60,
    rollover: 4,
    today: 153,
  },
  {
    why: 'New York: before DST start',
    crt: 1799571600,
    creationOffset: 300,
    nowMs: 1805011140000,
    offset: 240,
    rollover: 4,
    today: 62,
  },
  {
    why: 'New York: 04:00 EDT on DST start day',
    crt: 1799571600,
    creationOffset: 300,
    nowMs: 1805011200000,
    offset: 240,
    rollover: 4,
    today: 63,
  },
  {
    why: 'New York: 03:59 EST on DST end day',
    crt: 1799571600,
    creationOffset: 300,
    nowMs: 1825577940000,
    offset: 300,
    rollover: 4,
    today: 300,
  },
  {
    why: 'New York: 04:00 EST on DST end day',
    crt: 1799571600,
    creationOffset: 300,
    nowMs: 1825578000000,
    offset: 300,
    rollover: 4,
    today: 301,
  },
  {
    why: 'Sydney: created in AEDT, 03:59 after DST end (AEST)',
    crt: 1799514000,
    creationOffset: -660,
    nowMs: 1806775140000,
    offset: -600,
    rollover: 4,
    today: 83,
  },
  {
    why: 'Sydney: 04:00 AEST after DST end',
    crt: 1799514000,
    creationOffset: -660,
    nowMs: 1806775200000,
    offset: -600,
    rollover: 4,
    today: 84,
  },
  {
    why: 'Sydney: 04:00 AEDT after DST start',
    crt: 1799514000,
    creationOffset: -660,
    nowMs: 1822496400000,
    offset: -660,
    rollover: 4,
    today: 266,
  },
  {
    why: 'Berlin rollover 0: 23:59',
    crt: 1799535600,
    creationOffset: -60,
    nowMs: 1799708340000,
    offset: -60,
    rollover: 0,
    today: 1,
  },
  {
    why: 'Berlin rollover 0: 00:00',
    crt: 1799535600,
    creationOffset: -60,
    nowMs: 1799708400000,
    offset: -60,
    rollover: 0,
    today: 2,
  },
];

describe('TC-034 day number (BR-010)', () => {
  it.each(ROWS)('$why → day $today', ({ crt, creationOffset, nowMs, offset, rollover, today }) => {
    expect(dayNumber({ crt, creationOffset, rollover }, nowMs, offset)).toBe(today);
  });

  it('uses the current offset for crt when the collection has no creationOffset', () => {
    expect(dayNumber({ crt: 1799550000, rollover: 4 }, 1799636400000, -60)).toBe(1);
  });

  it('schedDay starts a day at the rollover hour, local time', () => {
    // 1970-01-02 03:59 and 04:00 UTC with offset 0
    expect(schedDay(86_400 + 4 * 3600 - 1, 0, 4)).toBe(0);
    expect(schedDay(86_400 + 4 * 3600, 0, 4)).toBe(1);
    // the same instants an hour west of UTC (offset +60) are an hour earlier locally
    expect(schedDay(86_400 + 5 * 3600 - 1, 60, 4)).toBe(0);
  });

  it('nextDayStart is the epoch second of the next rollover', () => {
    const row = ROWS[2];
    if (!row) throw new Error('row missing');
    // 03:59 Berlin → the day starts at 04:00 Berlin, one minute later
    expect(nextDayStart(1799636340000, -60, 4)).toBe(1799636400);
    expect(nextDayStart(row.nowMs, -60, 4)).toBe(1799636400 + 86_400);
  });
});
