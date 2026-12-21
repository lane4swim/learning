// stats.get (API-021, FR-105…FR-108, FR-110, SCR-009): today, forecast, reviews per day, heatmap,
// card counts and distributions for a deck subtree or the whole collection. Daily figures come
// from the aggregates (BR-071) through the `day` index; card panels from the cards of the scope
// through the `sched` index (deck scope) or one chunked pass (collection). Never reads the revlog
// (NFR-PERF-007). Read-only: no lock, no command.
import type { IDBPDatabase } from 'idb';
import type { Card, DailyStats, Deck } from '../../domain/model/types';
import { dayNumber } from '../../domain/scheduler/day';
import {
  cardPanels,
  dailyPanels,
  HEATMAP_DAYS,
  RANGE_DAYS,
  type Bucket,
  type CardCounts,
  type ReviewDay,
  type StatsRange,
  type TodayPanel,
} from '../../domain/stats/panels';
import { RecallError } from '../../shared/errors';
import type { WorkerServices } from '../rpc/types';
import { createReader, type Reader } from '../store/repo';
import { writeVersion } from '../store/tx';
import { collectionDb, deviceEnv } from './collection';
import { readConfig, type DayEnv } from './queue';

export interface StatsParams {
  deckId: number | null;
  range: StatsRange;
}

export interface Stats {
  scope: { deckId: number | null; deckIds: number[] };
  range: StatsRange;
  /** Today's scheduler day (BR-010). */
  day: number;
  today: TodayPanel;
  /** Cards due per day from today; index 0 includes overdue cards and today's learning cards. */
  forecast: number[];
  overdue: number;
  /** Answers per day over the range, oldest first. */
  reviews: ReviewDay[];
  /** Answers per day over the last 365 days, oldest first. */
  heatmap: number[];
  counts: CardCounts;
  intervals: Bucket[];
  ease: Bucket[];
  difficulty: Bucket[];
}

const RANGES = Object.keys(RANGE_DAYS) as StatsRange[];
// Large chunks: on 200k cards, 5000 per read cost 1.1–1.9 s, 20000 about 0.9 s (#62).
const CARD_CHUNK = 20_000;

let statsEnv: DayEnv | undefined;

/**
 * Card panels by connection, kept until this instance writes (#62): reading every card costs
 * about 0.9 s on 200k cards, while the daily panels come from the small aggregates. Keyed by
 * scope, range and day; dropped as a whole when the write version changes. Only the writer
 * instance caches, because it sees every write.
 */
type CardPanelsResult = ReturnType<typeof cardPanels>;
const panelCache = new WeakMap<IDBPDatabase, { version: number; entries: Map<string, CardPanelsResult> }>();

async function cachedCardPanels(
  services: WorkerServices,
  db: IDBPDatabase,
  key: string,
  compute: () => Promise<CardPanelsResult>,
): Promise<CardPanelsResult> {
  if (services.lock.state !== 'writer') return compute();
  const version = writeVersion();
  let cache = panelCache.get(db);
  if (cache?.version !== version) {
    cache = { version, entries: new Map() };
    panelCache.set(db, cache);
  }
  const hit = cache.entries.get(key);
  if (hit) return hit;
  const panels = await compute();
  // Kept only if no write started or ended while the cards were read.
  if (writeVersion() === version) cache.entries.set(key, panels);
  return panels;
}

/** Test hook: the clock and offset stats.get uses (undefined restores the device's). */
export function setStatsEnv(next: DayEnv | undefined): void {
  statsEnv = next;
}

export function statsParams(params: unknown): StatsParams {
  if (typeof params !== 'object' || params === null || Array.isArray(params)) {
    throw new RecallError('VALIDATION', 'stats.get takes {deckId?, range}');
  }
  const { deckId, range } = params as Record<string, unknown>;
  if (typeof range !== 'string' || !RANGES.includes(range as StatsRange)) {
    throw new RecallError('VALIDATION', `range must be one of ${RANGES.join(', ')}`, { field: 'range' });
  }
  if (deckId !== undefined && deckId !== null && !Number.isSafeInteger(deckId)) {
    throw new RecallError('VALIDATION', 'deckId must be an integer', { field: 'deckId' });
  }
  return { deckId: typeof deckId === 'number' ? deckId : null, range: range as StatsRange };
}

/** The deck and its descendants (by name, case-insensitive). */
function subtree(decks: readonly Deck[], root: Deck): number[] {
  const prefix = `${root.nameKey}::`;
  return decks
    .filter((d) => d.id === root.id || d.nameKey.startsWith(prefix))
    .map((d) => d.id)
    .sort((a, b) => a - b);
}

async function scopeCards(db: IDBPDatabase, reader: Reader, decks: readonly Deck[], ids: Set<number> | null) {
  const cards: Card[] = [];
  if (ids === null) {
    let last: number | null = null;
    for (;;) {
      const range: IDBKeyRange | null = last === null ? null : IDBKeyRange.lowerBound(last, true);
      const chunk: Card[] = await reader.getAll('cards', range, CARD_CHUNK);
      cards.push(...chunk);
      const tail: Card | undefined = chunk.at(-1);
      if (!tail || chunk.length < CARD_CHUNK) return cards;
      last = tail.id;
    }
  }
  // Normal decks of the scope by their own cards; filtered decks are read for cards whose home deck
  // is in the scope (and for their own cards when the filtered deck itself is the scope).
  const reads = decks
    .filter((d) => ids.has(d.id) || d.dyn === 1)
    .map(async (deck) => {
      const own = (await db.getAllFromIndex('cards', 'sched', IDBKeyRange.bound([deck.id], [deck.id, []]))) as Card[];
      return own.filter((c) => (c.odid !== 0 ? ids.has(c.odid) || ids.has(c.did) : ids.has(c.did)));
    });
  for (const part of await Promise.all(reads)) cards.push(...part);
  return cards;
}

async function scopeStats(reader: Reader, ids: Set<number> | null, today: number): Promise<DailyStats[]> {
  const from = today - Math.max(HEATMAP_DAYS, ...Object.values(RANGE_DAYS)) + 1;
  const records = await reader.getAllFromIndex('dailyStats', 'day', IDBKeyRange.bound(from, today));
  return ids === null ? records : records.filter((r) => ids.has(r.did));
}

export async function getStats(
  services: WorkerServices,
  params: StatsParams,
  env: DayEnv = statsEnv ?? deviceEnv,
): Promise<Stats> {
  const db = await collectionDb(services);
  const reader = createReader(db);
  const [config, decks] = await Promise.all([readConfig(reader), reader.getAll('decks')]);
  let deckIds: number[] = [];
  let ids: Set<number> | null = null;
  if (params.deckId !== null) {
    const root = decks.find((d) => d.id === params.deckId);
    if (!root) throw new RecallError('NOT_FOUND', `Deck ${String(params.deckId)} not found`, { field: 'deckId' });
    deckIds = subtree(decks, root);
    ids = new Set(deckIds);
  }
  const nowMs = env.now();
  const day = dayNumber(config, nowMs, env.timezoneOffset(nowMs));
  const key = `${String(params.deckId)}/${params.range}/${String(day)}`;
  const [records, panels] = await Promise.all([
    scopeStats(reader, ids, day),
    cachedCardPanels(services, db, key, async () =>
      cardPanels(await scopeCards(db, reader, decks, ids), day, params.range),
    ),
  ]);
  const daily = dailyPanels(records, day, params.range);
  return {
    scope: { deckId: params.deckId, deckIds },
    range: params.range,
    day,
    today: daily.today,
    forecast: panels.forecast,
    overdue: panels.overdue,
    reviews: daily.reviews,
    heatmap: daily.heatmap,
    counts: panels.counts,
    intervals: panels.intervals,
    ease: panels.ease,
    difficulty: panels.difficulty,
  };
}
