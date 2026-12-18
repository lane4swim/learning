// Automatic-backup rules (FR-117, FR-118, AS-008): retention, the weekly media backup and the
// backup-file reminder. Pure functions; the clock and the time zone are passed in.

export interface RetentionEntry {
  file: string;
  /** Epoch ms. */
  created: number;
}

/** AS-008: the 20 most recent, one per day for 7 days, one per week for 4 weeks. */
export const KEEP_RECENT = 20;
export const KEEP_DAYS = 7;
export const KEEP_WEEKS = 4;
/** FR-117: automatic backups carry media at most once a week. */
export const MEDIA_INTERVAL_MS = 7 * 86_400_000;
/** FR-118: remind the user when no backup file was saved for 30 days. */
export const REMINDER_AFTER_MS = 30 * 86_400_000;

const DAY_MS = 86_400_000;

/** Local day number of `ms`; `timezoneOffset` is minutes west of UTC (Date#getTimezoneOffset). */
function localDay(ms: number, timezoneOffset: number): number {
  return Math.floor((ms - timezoneOffset * 60_000) / DAY_MS);
}

/**
 * Splits backups into those the policy keeps and those to delete: a backup is kept if it is among
 * the KEEP_RECENT newest, or the newest of one of the last KEEP_DAYS local days (today included),
 * or the newest of one of the last KEEP_WEEKS weeks (week w = days 7w…7w+6 before today). Both
 * lists keep the input order.
 */
export function retain(
  entries: readonly RetentionEntry[],
  nowMs: number,
  timezoneOffset: number,
): { keep: string[]; drop: string[] } {
  const newestFirst = [...entries].sort((a, b) => b.created - a.created || (a.file < b.file ? 1 : -1));
  const kept = new Set(newestFirst.slice(0, KEEP_RECENT).map((entry) => entry.file));
  const today = localDay(nowMs, timezoneOffset);
  const days = new Set<number>();
  const weeks = new Set<number>();
  for (const entry of newestFirst) {
    const back = today - localDay(entry.created, timezoneOffset);
    if (back < 0) continue;
    if (back < KEEP_DAYS && !days.has(back)) {
      days.add(back);
      kept.add(entry.file);
    }
    const week = Math.floor(back / 7);
    if (week < KEEP_WEEKS && !weeks.has(week)) {
      weeks.add(week);
      kept.add(entry.file);
    }
  }
  return {
    keep: entries.filter((entry) => kept.has(entry.file)).map((entry) => entry.file),
    drop: entries.filter((entry) => !kept.has(entry.file)).map((entry) => entry.file),
  };
}

/** True when an automatic backup should include media: none with media in the last week. */
export function mediaDue(lastWithMedia: number | null, nowMs: number): boolean {
  return lastWithMedia === null || nowMs - lastWithMedia >= MEDIA_INTERVAL_MS;
}

/**
 * True when no backup file was saved for REMINDER_AFTER_MS. Without any saved file the time counts
 * from `since` (first use of automatic backups), so a new collection is not reminded at once.
 */
export function reminderDue(state: { lastSaved: number | null; since: number }, nowMs: number): boolean {
  return nowMs - (state.lastSaved ?? state.since) >= REMINDER_AFTER_MS;
}
