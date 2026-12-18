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

async function loadInput(db: IDBPDatabase, deckId: number, env: DayEnv): Promise<QueueInput> {
  const reader = createReader(db);
  const nowMs = env.now();
  const config = await readConfig(reader);
  const today = dayNumber(config, nowMs, env.timezoneOffset(nowMs));
  const decks: Deck[] = await reader.getAll('decks');
  const presets: Preset[] = await reader.getAll('presets');
  const tree = deckTree(decks);
  const subtree = tree.subtree(deckId);
  if (subtree.length === 0) throw new RecallError('NOT_FOUND', `Deck ${String(deckId)} does not exist`);

  const fixed: Card[] = [];
  for (const deck of subtree) {
    fixed.push(...(await reader.getAllFromIndex('cards', 'sched', range(deck.id, 1, Number.POSITIVE_INFINITY))));
    fixed.push(...(await reader.getAllFromIndex('cards', 'sched', range(deck.id, 3, today))));
    fixed.push(...(await reader.getAllFromIndex('cards', 'sched', range(deck.id, 2, today))));
  }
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
      if (count === 0 || loaded.get(did)?.length === count) continue;
      loaded.set(did, await reader.getAllFromIndex('cards', 'sched', range(did, 0, Number.POSITIVE_INFINITY), count));
    }
    const input: QueueInput = { ...base, cards: [...fixed, ...[...loaded.values()].flat()] };
    if (loadAll) return input;
    const skipped = buildQueue(input).newSkippedBySibling;
    let more = false;
    for (const [did, count] of wanted) {
      const lost = skipped[did] ?? 0;
      if (count !== undefined && lost > 0 && loaded.get(did)?.length === count) {
        wanted.set(did, count + lost);
        more = true;
      }
    }
    if (!more) return input;
  }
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
export async function loadCounts(services: WorkerServices, deckId: number, env: DayEnv = deviceEnv): Promise<Counts> {
  const db = await collectionDb(services);
  const input = await loadInput(db, deckId, env);
  return queueCounts(buildQueue(input), input.nowMs);
}
