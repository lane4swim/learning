// Daily aggregates (BR-071, ENT-DailyStats): one record per scheduler day and deck, kept up to
// date by applying each answer in its own command (IU-024) and inverting it on undo (IU-025);
// `recompute` rebuilds them from the revlog. All functions are pure.
import type { CollectionConfig, DailyStats, RevlogEntry } from '../model/types';

/** A card is mature when its interval before the answer is ≥ 21 days (BR-071). */
export const MATURE_DAYS = 21;

/** The input of apply / invert: one revlog entry with its day, deck and new-card flag. */
export interface AnswerFact {
  /** Scheduler day of the answer (BR-010). */
  day: number;
  /** Home deck of the card at answer time (odid for a card in a filtered deck). */
  did: number;
  entry: Pick<RevlogEntry, 'ease' | 'type' | 'lastIvl' | 'time'>;
  /** The card was new before this answer (first answer, or first after a reset to new). */
  introduced: boolean;
}

export function emptyStats(day: number, did: number): DailyStats {
  return {
    day,
    did,
    count: 0,
    timeMs: 0,
    byType: [0, 0, 0, 0, 0],
    again: 0,
    youngCorrect: 0,
    youngTotal: 0,
    matureCorrect: 0,
    matureTotal: 0,
    introduced: 0,
  };
}

const isAnswer = (e: Pick<RevlogEntry, 'ease'>): boolean => e.ease >= 1 && e.ease <= 4;

/** byType slot: learn 0, review 1, relearn 2, filtered 3; manual (4) and rescheduled (5) → 4. */
function typeSlot(type: RevlogEntry['type']): 0 | 1 | 2 | 3 | 4 {
  return type === 4 || type === 5 ? 4 : type;
}

function change(record: DailyStats, fact: AnswerFact, sign: 1 | -1): DailyStats {
  if (record.day !== fact.day || record.did !== fact.did) {
    throw new Error(`Aggregate ${String(record.day)}/${String(record.did)} does not match the answer`);
  }
  const { entry } = fact;
  const next: DailyStats = { ...record, byType: [...record.byType] };
  next.byType[typeSlot(entry.type)] += sign;
  if (!isAnswer(entry)) return next;
  next.count += sign;
  next.timeMs += sign * entry.time;
  if (entry.ease === 1) next.again += sign;
  if (entry.type === 1) {
    const correct = entry.ease > 1 ? sign : 0;
    if (entry.lastIvl >= MATURE_DAYS) {
      next.matureTotal += sign;
      next.matureCorrect += correct;
    } else {
      next.youngTotal += sign;
      next.youngCorrect += correct;
    }
  }
  if (fact.introduced) next.introduced += sign;
  return next;
}

/** The record after the answer: creates it when there is none (BR-071). */
export function applyAnswer(record: DailyStats | undefined, fact: AnswerFact): DailyStats {
  return change(record ?? emptyStats(fact.day, fact.did), fact, 1);
}

function isEmpty(record: DailyStats): boolean {
  return (
    record.extra === undefined &&
    record.count === 0 &&
    record.timeMs === 0 &&
    record.byType.every((n) => n === 0) &&
    record.again === 0 &&
    record.youngCorrect === 0 &&
    record.youngTotal === 0 &&
    record.matureCorrect === 0 &&
    record.matureTotal === 0 &&
    record.introduced === 0
  );
}

/**
 * Undoes `applyAnswer` exactly; undefined means the record is empty again and is deleted (apply
 * never leaves an all-zero record, so a record apply created disappears).
 */
export function invertAnswer(record: DailyStats, fact: AnswerFact): DailyStats | undefined {
  const next = change(record, fact, -1);
  return isEmpty(next) ? undefined : next;
}

/**
 * Tracks which entries introduced a new card: its first answer, and the first answer after a
 * reset to new (a manual entry with ivl 0), when that answer is a learning answer (type 0).
 * Feed the entries in id (time) order.
 */
export function createIntroducedTracker(): (entry: RevlogEntry) => boolean {
  const waiting = new Map<number, boolean>();
  return (entry) => {
    if (!isAnswer(entry)) {
      if (entry.ivl === 0) waiting.set(entry.cid, true);
      return false;
    }
    const introduced = (waiting.get(entry.cid) ?? true) && entry.type === 0;
    waiting.set(entry.cid, false);
    return introduced;
  };
}

/** Ids of the entries that introduced a new card (see createIntroducedTracker). */
export function introducedIds(revlog: readonly RevlogEntry[]): Set<number> {
  const track = createIntroducedTracker();
  return new Set(
    [...revlog]
      .sort((a, b) => a.id - b.id)
      .filter(track)
      .map((e) => e.id),
  );
}

/** The sum of two records of the same day and deck (merging partial aggregates). */
export function addStats(a: DailyStats | undefined, b: DailyStats): DailyStats {
  if (!a) return b;
  if (a.day !== b.day || a.did !== b.did) throw new Error('Aggregates of different days or decks');
  return {
    ...a,
    count: a.count + b.count,
    timeMs: a.timeMs + b.timeMs,
    byType: [
      a.byType[0] + b.byType[0],
      a.byType[1] + b.byType[1],
      a.byType[2] + b.byType[2],
      a.byType[3] + b.byType[3],
      a.byType[4] + b.byType[4],
    ],
    again: a.again + b.again,
    youngCorrect: a.youngCorrect + b.youngCorrect,
    youngTotal: a.youngTotal + b.youngTotal,
    matureCorrect: a.matureCorrect + b.matureCorrect,
    matureTotal: a.matureTotal + b.matureTotal,
    introduced: a.introduced + b.introduced,
  };
}

/**
 * Aggregates from scratch, sorted by day then deck. `deckOf` gives a card's home deck (undefined
 * for a deleted card, whose entries are skipped); `dayOf` the scheduler day of an epoch-ms time.
 */
export function recompute(
  revlog: readonly RevlogEntry[],
  deckOf: (cid: number) => number | undefined,
  dayOf: (ms: number) => number,
): DailyStats[] {
  const introduced = introducedIds(revlog);
  const records = new Map<string, DailyStats>();
  for (const entry of revlog) {
    const did = deckOf(entry.cid);
    if (did === undefined) continue;
    const fact: AnswerFact = { day: dayOf(entry.id), did, entry, introduced: introduced.has(entry.id) };
    const key = `${String(fact.day)}/${String(did)}`;
    records.set(key, applyAnswer(records.get(key), fact));
  }
  return [...records.values()].sort((a, b) => a.day - b.day || a.did - b.did);
}

/**
 * Scheduler day of a revlog entry (BR-010 as interpreted in IU-020: crt is read with its
 * creation offset). `offsetMinutes` is minutes west of UTC.
 */
export function revlogDay(
  idMs: number,
  config: Pick<CollectionConfig, 'crt' | 'rollover'> & { creationOffset?: number | undefined },
  offsetMinutes: number,
): number {
  const local = Math.floor(idMs / 1000) - offsetMinutes * 60;
  const now = Math.floor((local - config.rollover * 3600) / 86_400);
  const created = Math.floor((config.crt - (config.creationOffset ?? offsetMinutes) * 60) / 86_400);
  return now - created;
}
