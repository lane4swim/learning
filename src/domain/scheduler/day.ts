// Scheduler day (BR-010, FR-089). Offsets are minutes west of UTC, as Date#getTimezoneOffset()
// returns them; they are passed in, never read from the environment (§7.12).
import type { CollectionConfig } from '../model/types';

export const DAY_SECONDS = 86_400;

/** The scheduler day of an epoch-seconds time: days start at `rollover` o'clock local time. */
export function schedDay(seconds: number, offsetMinutes: number, rollover: number): number {
  return Math.floor((seconds - offsetMinutes * 60 - rollover * 3600) / DAY_SECONDS);
}

/** Calendar day (local midnight to midnight) of an epoch-seconds time. */
function calendarDay(seconds: number, offsetMinutes: number): number {
  return Math.floor((seconds - offsetMinutes * 60) / DAY_SECONDS);
}

/**
 * BR-010 `today = schedDay(now) − schedDay(crt)`. `now` uses the device's current offset; crt is
 * read with the offset at creation (`creationOffset`) as Anki does, so a DST change or a move to
 * another timezone never skips or repeats a day. crt lies at the rollover hour of the creation
 * day, so its scheduler day is its calendar day; the calendar day keeps `today` stable if the
 * rollover hour is changed later.
 */
export function dayNumber(
  config: Pick<CollectionConfig, 'crt' | 'rollover'> & { creationOffset?: number | undefined },
  nowMs: number,
  offsetMinutes: number,
): number {
  const now = schedDay(Math.floor(nowMs / 1000), offsetMinutes, config.rollover);
  return now - calendarDay(config.crt, config.creationOffset ?? offsetMinutes);
}

/** Epoch seconds at which the scheduler day after the one containing `nowMs` starts. */
export function nextDayStart(nowMs: number, offsetMinutes: number, rollover: number): number {
  const day = schedDay(Math.floor(nowMs / 1000), offsetMinutes, rollover);
  return (day + 1) * DAY_SECONDS + rollover * 3600 + offsetMinutes * 60;
}
