// WF-04 day rollover (FR-093, BR-011): at the first activity of a new scheduler day, buried cards
// (queues −2/−3) return to their queues (§11.1) and the per-deck today counters start at 0.
// The day of the last rollover is kept in the config as Anki's `lastUnburied` (under `extra`).
import type { Card, CollectionConfig, DayCount, Deck } from '../../domain/model/types';
import { dayNumber } from '../../domain/scheduler/day';
import type { WorkerServices } from '../rpc/types';
import { createReader, createRepo } from '../store/repo';
import { BULK_CHUNK, runCommand } from '../store/tx';
import { collectionDb, deviceEnv } from './collection';
import { readConfig, type DayEnv } from './queue';

export interface RolloverResult {
  today: number;
  /** False when the rollover of `today` had already run. */
  ran: boolean;
  unburied: number;
  decksReset: number;
}

/** §11.1: the active queue a card returns to when it is unburied or unsuspended. */
export function restoredQueue(card: Pick<Card, 'type' | 'due'>): Card['queue'] {
  if (card.type === 0) return 0;
  if (card.type === 2) return 2;
  return card.due > 1_000_000_000 ? 1 : 3;
}

const COUNTERS = ['newToday', 'revToday', 'lrnToday', 'timeToday'] as const;

function resetCounters(deck: Deck, today: number): Deck | null {
  const stale = COUNTERS.filter((key) => {
    const pair: DayCount | undefined = deck[key];
    return pair !== undefined && pair[0] !== today;
  });
  if (stale.length === 0) return null;
  const reset: Deck = { ...deck };
  for (const key of stale) reset[key] = [today, 0];
  return reset;
}

function lastUnburied(config: CollectionConfig): number | undefined {
  const value = config.extra?.lastUnburied;
  return typeof value === 'number' ? value : undefined;
}

const BURIED = IDBKeyRange.bound([-3, Number.NEGATIVE_INFINITY], [-2, Number.POSITIVE_INFINITY]);

/** Runs WF-04 once per scheduler day; call it on app focus and every minute while open (§11.6). */
export async function runRollover(services: WorkerServices, env: DayEnv = deviceEnv): Promise<RolloverResult> {
  const db = await collectionDb(services);
  const nowMs = env.now();
  const config = await readConfig(createReader(db));
  const today = dayNumber(config, nowMs, env.timezoneOffset(nowMs));
  const last = lastUnburied(config);
  if (last !== undefined && last >= today) return { today, ran: false, unburied: 0, decksReset: 0 };

  let unburied = 0;
  for (;;) {
    const count = await runCommand(db, ['cards'], services.lock, async (tx) => {
      const repo = createRepo(tx);
      const buried = await repo.getAllFromIndex('cards', 'queueDue', BURIED, BULK_CHUNK);
      for (const card of buried) await repo.save('cards', { ...card, queue: restoredQueue(card) }, nowMs);
      return buried.length;
    });
    unburied += count;
    if (count < BULK_CHUNK) break;
  }

  // The marker is written last, with the counters, so an interrupted rollover runs again.
  const decksReset = await runCommand(db, ['decks', 'meta'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    let reset = 0;
    for (const deck of await repo.getAll('decks')) {
      const next = resetCounters(deck, today);
      if (next) {
        await repo.put('decks', next);
        reset += 1;
      }
    }
    const fresh = (await repo.get('meta', 'config')) as { value: CollectionConfig } | undefined;
    if (fresh) {
      await repo.put('meta', {
        key: 'config',
        value: { ...fresh.value, extra: { ...fresh.value.extra, lastUnburied: today } },
      });
    }
    return reset;
  });
  return { today, ran: true, unburied, decksReset };
}
