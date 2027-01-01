// Streak (FR-139, BR-073): consecutive counted days with earned rest days and pauses. Pure: the
// counted days, the pauses and today are passed in as scheduler day numbers (BR-010). A pause
// skips only the days without answers: studied days count as always (D-82).

/** One rest day is earned on every REST_EVERY-th counted day of a run (D-80e). */
export const REST_EVERY = 7;
/** At most this many rest days are banked (D-80e). */
export const REST_MAX = 2;

/** A pause from `from` (inclusive) to `to` (exclusive: the day of resuming); open while `to` is absent. */
export interface Pause {
  from: number;
  to?: number;
}

export interface Streak {
  current: number;
  best: number;
  restDays: number;
  /** Today lies in a pause. */
  paused: boolean;
}

const inPause = (day: number, pauses: readonly Pause[]): boolean =>
  pauses.some((p) => day >= p.from && (p.to === undefined || day < p.to));

export function computeStreak(countedDays: Iterable<number>, pauses: readonly Pause[], today: number): Streak {
  const counted = new Set(countedDays);
  const paused = inPause(today, pauses);
  let first = Number.POSITIVE_INFINITY;
  for (const day of counted) if (day < first) first = day;
  let run = 0;
  let bank = 0;
  let best = 0;
  for (let day = first; day <= today; day += 1) {
    // Studied days count even inside a pause; a pause only skips the days without answers (D-82).
    if (!counted.has(day) && inPause(day, pauses)) continue;
    if (counted.has(day)) {
      run += 1;
      if (run % REST_EVERY === 0) bank = Math.min(REST_MAX, bank + 1);
      if (run > best) best = run;
    } else if (day === today) {
      // Today never ends a run.
    } else if (bank > 0) {
      bank -= 1;
    } else {
      run = 0;
      bank = 0;
    }
  }
  return { current: run, best, restDays: bank, paused };
}
