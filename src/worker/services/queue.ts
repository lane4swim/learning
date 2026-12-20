// Worker adapter of the v3 queue (BR-020…BR-025): loads the candidate cards of a deck subtree
// through the `sched` index ([did, queue, due]) and calls the pure builder. Counts use the same
// code (BR-025). Reads only; no command.
import type { IDBPDatabase } from 'idb';
import type { Card, CollectionConfig, Deck, Preset } from '../../domain/model/types';
import { dayNumber } from '../../domain/scheduler/day';
import { createLimits, deckTree, newIgnoresReviewLimit, presetOfDeck } from '../../domain/scheduler/limits';
import { NEW_GATHER, orderOptions } from '../../domain/scheduler/order';
import { buildQueue, queueCounts, type Counts, type QueueInput, type StudyQueue } from '../../domain/scheduler/queue';
import { RecallError } from '../../shared/errors';
import type { WorkerServices } from '../rpc/types';
import { createReader, type Reader } from '../store/repo';
import { collectionDb, deviceEnv, type CollectionEnv } from './collection';

export type DayEnv = Pick<CollectionEnv, 'now' | 'timezoneOffset'>;

const range = (did: number, queue: number, upper: number) =>
  IDBKeyRange.bound([did, queue, Number.NEGATIVE_INFINITY], [did, queue, upper]);

export async function readConfig(reader: Reader): Promise<CollectionConfig> {
  const meta = (await reader.get('meta', 'config')) as { value: CollectionConfig } | undefined;
  if (!meta) throw new RecallError('INTERNAL', 'The collection has no config (collection.open first)');
  return meta.value;
}

/**
 * The candidate cards read from the `sched` index, kept for the queues built in one call: the
 * deck list builds the queue of every deck, and a parent's subtree holds its children, so each
 * deck's cards are read once and shared (#61). Reads only; the builder gets the same cards as
 * without the cache.
 */
export class QueueReads {
  private readonly fixed = new Map<string, Promise<Card[]>>();
  private readonly news = new Map<number, { cards: Card[]; complete: boolean }>();

  constructor(private readonly reader: Reader) {}

  /** Intraday learning, and interday learning and reviews due by `today`, of one deck. */
  due(did: number, today: number): Promise<Card[]> {
    const key = `${String(did)}/${String(today)}`;
    let cards = this.fixed.get(key);
    if (!cards) {
      cards = Promise.all([
        this.reader.getAllFromIndex('cards', 'sched', range(did, 1, Number.POSITIVE_INFINITY)),
        this.reader.getAllFromIndex('cards', 'sched', range(did, 3, today)),
        this.reader.getAllFromIndex('cards', 'sched', range(did, 2, today)),
      ]).then((parts) => parts.flat());
      this.fixed.set(key, cards);
    }
    return cards;
  }

  /** The first `count` new cards of one deck in `sched` order (all of them without a count). */
  async newCards(did: number, count: number | undefined): Promise<Card[]> {
    const page = this.news.get(did) ?? { cards: [], complete: false };
    const enough = count !== undefined && page.cards.length >= count;
    if (!page.complete && !enough) {
      const more = await readNewAfter(this.reader, did, page.cards, count);
      page.cards = [...page.cards, ...more];
      page.complete = count === undefined || page.cards.length < count;
      this.news.set(did, page);
    }
    return count === undefined ? page.cards : page.cards.slice(0, count);
  }
}

async function loadInput(db: IDBPDatabase, deckId: number, env: DayEnv, given?: QueueReads): Promise<QueueInput> {
  const reader = createReader(db);
  const reads = given ?? new QueueReads(reader);
  const nowMs = env.now();
  const config = await readConfig(reader);
  const today = dayNumber(config, nowMs, env.timezoneOffset(nowMs));
  const decks: Deck[] = await reader.getAll('decks');
  const presets: Preset[] = await reader.getAll('presets');
  const tree = deckTree(decks);
  const subtree = tree.subtree(deckId);
  if (subtree.length === 0) throw new RecallError('NOT_FOUND', `Deck ${String(deckId)} does not exist`);

  const fixed = (await Promise.all(subtree.map((deck) => reads.due(deck.id, today)))).flat();
  const base: QueueInput = {
    rootDeckId: deckId,
    decks,
    presets,
    cards: fixed,
    today,
    nowMs,
    collapseTime: config.collapseTime,
    fsrs: config.fsrs,
  };

  // New cards: random gather orders need every new card of the subtree. Otherwise a deck can
  // contribute at most its new budget, in index order (position), plus the siblings the builder
  // leaves out; load that many and load more for a deck whose page was full and lost siblings.
  const presetById = new Map(presets.map((p) => [p.id, p] as const));
  const rootPreset = presetOfDeck(tree.byId.get(deckId), presetById);
  const gather = orderOptions(rootPreset).newGather;
  const loadAll = gather === NEW_GATHER.RANDOM_CARDS || gather === NEW_GATHER.RANDOM_NOTES;
  const limits = createLimits(tree, presetById, today, newIgnoresReviewLimit(rootPreset));
  const wanted = new Map<number, number | undefined>(
    subtree.map((d) => [d.id, loadAll ? undefined : Math.min(limits.newBudget(d.id), 2 ** 32 - 1)] as const),
  );
  const loaded = new Map<number, Card[]>();
  for (;;) {
    for (const [did, count] of wanted) {
      if (count === 0 || (count !== undefined && (loaded.get(did)?.length ?? 0) >= count)) continue;
      loaded.set(did, await reads.newCards(did, count));
    }
    const input: QueueInput = { ...base, cards: [...fixed, ...[...loaded.values()].flat()] };
    if (loadAll) return input;
    const skipped = buildQueue(input).newSkippedBySibling;
    let more = false;
    for (const [did, count] of wanted) {
      const lost = skipped[did] ?? 0;
      // A full page that lost cards to siblings while the limits had room: read on, at least
      // doubling the page so that a long run of siblings takes few rounds (#61).
      if (count !== undefined && lost > 0 && loaded.get(did)?.length === count) {
        wanted.set(did, count + Math.max(lost, count));
        more = true;
      }
    }
    if (!more) return input;
  }
}

/**
 * The new cards of `did` in `sched` order after the `have` already read, up to `count` in all.
 * Reads on from the last card's position, so no card is read twice except those that share
 * that position (siblings do), which are dropped by id.
 */
async function readNewAfter(reader: Reader, did: number, have: Card[], count: number | undefined): Promise<Card[]> {
  const last = have.at(-1);
  if (!last) return reader.getAllFromIndex('cards', 'sched', range(did, 0, Number.POSITIVE_INFINITY), count);
  const ids = new Set(have.filter((c) => c.due === last.due).map((c) => c.id));
  const from = IDBKeyRange.bound([did, 0, last.due], [did, 0, Number.POSITIVE_INFINITY]);
  const more = count === undefined ? undefined : count - have.length + ids.size;
  const page = await reader.getAllFromIndex('cards', 'sched', from, more);
  return page.filter((c) => !ids.has(c.id));
}

/** The study queue of a deck and its subdecks at the current time (FR-068). */
export async function loadQueue(
  services: WorkerServices,
  deckId: number,
  env: DayEnv = deviceEnv,
): Promise<StudyQueue> {
  const db = await collectionDb(services);
  return buildQueue(await loadInput(db, deckId, env));
}

/** New / learning / review counts of a deck (FR-025, BR-025): the counts of its queue. */
export async function loadCounts(
  services: WorkerServices,
  deckId: number,
  env: DayEnv = deviceEnv,
  reads?: QueueReads,
): Promise<Counts> {
  const db = await collectionDb(services);
  const input = await loadInput(db, deckId, env, reads);
  return queueCounts(buildQueue(input), input.nowMs);
}
