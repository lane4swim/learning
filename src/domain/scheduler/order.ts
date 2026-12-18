// Display order options (v3), the R1 subset of §11.2.6, with Anki's numeric encodings (deck
// options proto: NewCardGatherPriority, NewCardSortOrder, ReviewMix, ReviewCardOrder). An absent
// key, or a value outside the R1 subset, means the §11.2.6 default.
import type { Card, Deck, Preset } from '../model/types';

export const NEW_GATHER = {
  DECK: 0,
  ASCENDING_POSITION: 1,
  RANDOM_NOTES: 3,
  RANDOM_CARDS: 4,
} as const;

export const NEW_SORT = {
  TEMPLATE: 0,
  GATHERED: 1,
  RANDOM: 4,
} as const;

/** newMix and interdayLearningMix. */
export const MIX = {
  MIX: 0,
  AFTER_REVIEWS: 1,
  BEFORE_REVIEWS: 2,
} as const;

export const REVIEW_ORDER = {
  DUE_THEN_RANDOM: 0,
  DUE_THEN_DECK: 1,
  INTERVALS_ASCENDING: 3,
  INTERVALS_DESCENDING: 4,
  /** "Relative overdueness"; with FSRS: retrievability ascending. */
  RETRIEVABILITY_ASCENDING: 7,
} as const;

type ValueOf<T> = T[keyof T];
export type NewGather = ValueOf<typeof NEW_GATHER>;
export type NewSort = ValueOf<typeof NEW_SORT>;
export type Mix = ValueOf<typeof MIX>;
export type ReviewOrder = ValueOf<typeof REVIEW_ORDER>;

export interface OrderOptions {
  newGather: NewGather;
  newSort: NewSort;
  newMix: Mix;
  interdayMix: Mix;
  reviewOrder: ReviewOrder;
}

function pick<T extends number>(value: number | undefined, allowed: Record<string, T>, fallback: T): T {
  return Object.values(allowed).find((v) => v === value) ?? fallback;
}

/** The order options of a preset; absent or unsupported values give the §11.2.6 defaults. */
export function orderOptions(preset: Preset | undefined): OrderOptions {
  return {
    newGather: pick(preset?.newGatherPriority, NEW_GATHER, NEW_GATHER.DECK),
    newSort: pick(preset?.newSortOrder, NEW_SORT, NEW_SORT.GATHERED),
    newMix: pick(preset?.newMix, MIX, MIX.MIX),
    interdayMix: pick(preset?.interdayLearningMix, MIX, MIX.MIX),
    reviewOrder: pick(preset?.reviewOrder, REVIEW_ORDER, REVIEW_ORDER.DUE_THEN_RANDOM),
  };
}

/**
 * A pseudo-random number in [0, 1) from an id and a salt (the day number for "random" orders),
 * so random orders are stable within a day and change from day to day.
 */
export function hash01(id: number, salt: number): number {
  let h = Math.imul((id % 0x1_0000_0000) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= Math.floor(id / 0x1_0000_0000);
  h = Math.imul(h ^ Math.imul(salt, 0xc2b2ae35), 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 0x1_0000_0000;
}

/** Deck order: name components compared case-insensitively, a parent before its children. */
export function compareDeckNames(a: Deck, b: Deck): number {
  const pa = a.name.toLowerCase().split('::');
  const pb = b.name.toLowerCase().split('::');
  for (let i = 0; i < Math.min(pa.length, pb.length); i += 1) {
    const x = pa[i] ?? '';
    const y = pb[i] ?? '';
    if (x !== y) return x < y ? -1 : 1;
  }
  return pa.length - pb.length;
}

/**
 * Spreads `two` evenly through `one` (Anki's intersperser): an item of `two` follows whenever
 * the share of `one` taken so far exceeds (|one| + 1) / (|two| + 1).
 */
export function intersperse<T>(one: readonly T[], two: readonly T[]): T[] {
  const ratio = (one.length + 1) / (two.length + 1);
  const out: T[] = [];
  let i = 0;
  let j = 0;
  while (i < one.length || j < two.length) {
    const takeOne = j >= two.length || (i < one.length && (i + 1) / (j + 1) <= ratio);
    if (takeOne) {
      out.push(one[i] as T);
      i += 1;
    } else {
      out.push(two[j] as T);
      j += 1;
    }
  }
  return out;
}

/** Combines reviews with another group (new or interday learning) per a mix option. */
export function mix<T>(reviews: readonly T[], other: readonly T[], mode: Mix): T[] {
  if (mode === MIX.AFTER_REVIEWS) return [...reviews, ...other];
  if (mode === MIX.BEFORE_REVIEWS) return [...other, ...reviews];
  return intersperse(reviews, other);
}

export type CardCompare = (a: Card, b: Card) => number;

/** Ties are broken by id so every order is total and deterministic. */
export const byId: CardCompare = (a, b) => a.id - b.id;

export function thenBy(...compares: CardCompare[]): CardCompare {
  return (a, b) => {
    for (const compare of compares) {
      const r = compare(a, b);
      if (r !== 0) return r;
    }
    return 0;
  };
}
