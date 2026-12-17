// Types of the SM-2 answer function (spec §11.2.3; plan IU-021).
import type { Card, CollectionConfig, Preset, RevlogEntry } from '../../model/types';

/** 1 Again, 2 Hard, 3 Good, 4 Easy. */
export type Rating = 1 | 2 | 3 | 4;

/** Returns a number in [0, 1) for (card id, reps) (BR-034). */
export type FuzzSource = (cardId: number, reps: number) => number;

/** Everything answer() needs besides the card and the rating (§7.12: time is passed in). */
export interface AnswerContext {
  /** Answer time, epoch ms. */
  now: number;
  /** Scheduler day number (BR-010). */
  today: number;
  /** The card's deck options preset. */
  preset: Preset;
  /** Collection config: `crt` gives the start of the next scheduler day. */
  config: CollectionConfig;
  /** Time from showing the front to rating, ms; capped at maxTaken (FR-071, BR-036). */
  timeMs: number;
  /** Fuzz random source; defaults to the deterministic fuzzRandom(card id, reps). */
  fuzz?: FuzzSource;
}

/** The interval a rating schedules: intraday steps in seconds, everything else in days. */
export interface Interval {
  unit: 'seconds' | 'days';
  value: number;
}

export interface AnswerResult {
  card: Card;
  revlog: RevlogEntry;
  /** BR-035: the note must be tagged `leech` (the card is already suspended if leechAction = 0). */
  leech: boolean;
  interval: Interval;
}
