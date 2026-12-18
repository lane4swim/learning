// TC-182 (AC-IU-014-2, FR-117, AS-008): retention keeps the 20 most recent backups, the newest of
// each of the last 7 days and the newest of each of the last 4 weeks; everything else is pruned.
// TC-185 (AC-IU-014-5, FR-118): the reminder is due 30 days after the last saved backup file.
// The clock and the time zone are injected.
import { describe, expect, it } from 'vitest';
import { MEDIA_INTERVAL_MS, mediaDue, reminderDue, retain, type RetentionEntry } from './retention';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// 2026-12-18 12:00 UTC, a Friday.
const NOW = Date.UTC(2026, 11, 18, 12, 0);

function entry(file: string, created: number): RetentionEntry {
  return { file, created };
}

/** One backup every 3 hours over the last 6 weeks: 336 entries, newest first by name order. */
function sixWeeks(): RetentionEntry[] {
  const list: RetentionEntry[] = [];
  for (let i = 0; i < 6 * 7 * 8; i += 1) list.push(entry(`b${String(i).padStart(3, '0')}`, NOW - i * 3 * HOUR));
  return list;
}

describe('TC-182 retention (FR-117, AS-008)', () => {
  it('keeps everything while there are at most 20 backups', () => {
    const list = Array.from({ length: 20 }, (_, i) => entry(`b${String(i)}`, NOW - i * 30 * DAY));
    expect(retain(list, NOW, 0)).toEqual({ keep: list.map((e) => e.file), drop: [] });
  });

  it('keeps 20 most recent ∪ newest per day for 7 days ∪ newest per week for 4 weeks over 6 weeks', () => {
    const list = sixWeeks();
    const { keep, drop } = retain(list, NOW, 0);
    // 20 most recent: b000…b019 (the last 60 hours, days 0…2 back).
    const recent = list.slice(0, 20).map((e) => e.file);
    // Newest per day (UTC): day 0 → b000 (12:00 today), day k → the 21:00 backup of that day.
    // Backup i is at NOW − 3i h; 21:00 of day k back is NOW − (15 + 24(k−1)) h → i = 5 + 8(k−1).
    const daily = ['b000', ...[1, 2, 3, 4, 5, 6].map((k) => `b${String(5 + 8 * (k - 1)).padStart(3, '0')}`)];
    // Week w covers days 7w…7w+6 back; its newest is the newest of day 7w: w = 1, 2, 3 → day 7, 14, 21.
    const weekly = ['b000', ...[7, 14, 21].map((k) => `b${String(5 + 8 * (k - 1)).padStart(3, '0')}`)];
    const expected = [...new Set([...recent, ...daily, ...weekly])].sort();
    expect([...keep].sort()).toEqual(expected);
    expect(keep.length + drop.length).toBe(list.length);
    expect(drop).not.toContain('b000');
    // Nothing older than 4 weeks survives.
    expect(keep.every((file) => (list.find((e) => e.file === file)?.created ?? 0) > NOW - 28 * DAY)).toBe(true);
  });

  it('counts days in local time (UTC+2: 23:30 UTC belongs to the next local day)', () => {
    // 21 older entries make sure the "20 most recent" rule does not hide the day rule.
    const filler = Array.from({ length: 20 }, (_, i) => entry(`r${String(i)}`, NOW - i * 60_000));
    const lateUtc = entry('late', Date.UTC(2026, 11, 16, 23, 30)); // 17 Dec 01:30 local
    const earlyUtc = entry('early', Date.UTC(2026, 11, 16, 20, 0)); // 16 Dec 22:00 local
    const local = retain([...filler, lateUtc, earlyUtc], NOW, -120);
    expect(local.keep).toContain('late');
    expect(local.keep).toContain('early');
    const utc = retain([...filler, lateUtc, earlyUtc], NOW, 0);
    expect(utc.keep).toContain('late');
    expect(utc.drop).toContain('early');
  });

  it('ignores the order of the input and keeps future-dated backups among the recent ones', () => {
    const list = sixWeeks().reverse();
    const future = entry('future', NOW + DAY);
    const { keep } = retain([...list, future], NOW, 0);
    expect(keep).toContain('future');
    expect(keep).toContain('b000');
  });
});

describe('TC-185 backup reminder (FR-118)', () => {
  it('is due 30 days after the last saved backup file', () => {
    expect(reminderDue({ lastSaved: NOW - 29 * DAY, since: NOW - 400 * DAY }, NOW)).toBe(false);
    expect(reminderDue({ lastSaved: NOW - 30 * DAY, since: NOW - 400 * DAY }, NOW)).toBe(true);
    expect(reminderDue({ lastSaved: NOW - 31 * DAY, since: NOW - 400 * DAY }, NOW)).toBe(true);
  });

  it('without any saved file it counts from first use, so a new collection is not nagged at once', () => {
    expect(reminderDue({ lastSaved: null, since: NOW - DAY }, NOW)).toBe(false);
    expect(reminderDue({ lastSaved: null, since: NOW - 30 * DAY }, NOW)).toBe(true);
  });
});

describe('media at most weekly (FR-117)', () => {
  it('includes media when the last backup with media is a week old or missing', () => {
    expect(MEDIA_INTERVAL_MS).toBe(7 * DAY);
    expect(mediaDue(null, NOW)).toBe(true);
    expect(mediaDue(NOW - 6 * DAY, NOW)).toBe(false);
    expect(mediaDue(NOW - 7 * DAY, NOW)).toBe(true);
  });
});
