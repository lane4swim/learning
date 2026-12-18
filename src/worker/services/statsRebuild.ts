// stats.rebuild (BR-071, FR-009): recomputes the daily aggregates from the revlog. Reads the
// revlog in id order in chunks of BULK_CHUNK, adds each chunk's aggregates in one command, and
// reports progress; cancellable between chunks (a cancelled rebuild leaves partial aggregates,
// and a new rebuild starts from scratch).
import type { Card, CollectionConfig, DailyStats, RevlogEntry } from '../../domain/model/types';
import { addStats, applyAnswer, createIntroducedTracker, revlogDay } from '../../domain/stats/aggregate';
import { RecallError } from '../../shared/errors';
import type { MethodContext } from '../rpc/types';
import { createReader, createRepo } from '../store/repo';
import { BULK_CHUNK, runCommand } from '../store/tx';
import { collectionDb, deviceEnv, type CollectionEnv } from './collection';

export const REBUILD_PHASE = 'stats.rebuild';

export interface RebuildResult {
  /** Revlog entries read. */
  revlog: number;
  /** Aggregate records written. */
  records: number;
}

/** All `dailyStats` keys ([day, did] arrays sort after every number key); built on use. */
const allStats = () => IDBKeyRange.lowerBound([]);

export async function rebuildStats(
  ctx: MethodContext,
  env: Pick<CollectionEnv, 'now' | 'timezoneOffset'> = deviceEnv,
): Promise<RebuildResult> {
  const db = await collectionDb(ctx.services);
  const reader = createReader(db);
  const meta = (await reader.get('meta', 'config')) as { value: CollectionConfig } | undefined;
  if (!meta) throw new RecallError('INTERNAL', 'The collection has no config (collection.open first)');
  const config = meta.value;
  const offset = env.timezoneOffset(env.now());
  const total = await reader.count('revlog');

  await runCommand(db, ['dailyStats'], ctx.services.lock, async (tx) => {
    await createRepo(tx).delete('dailyStats', allStats());
  });

  const isIntroduced = createIntroducedTracker();
  const homeDeck = new Map<number, number | undefined>();
  const written = new Set<string>();
  let done = 0;
  let lastId: number | null = null;
  for (;;) {
    ctx.throwIfCancelled();
    const range = lastId === null ? null : IDBKeyRange.lowerBound(lastId, true);
    const chunk: RevlogEntry[] = await reader.getAll('revlog', range, BULK_CHUNK);
    const last = chunk.at(-1);
    if (!last) break;
    lastId = last.id;

    for (const cid of new Set(chunk.map((e) => e.cid))) {
      if (homeDeck.has(cid)) continue;
      const card: Card | undefined = await reader.get('cards', cid);
      homeDeck.set(cid, card ? (card.odid !== 0 ? card.odid : card.did) : undefined);
    }
    const partial = new Map<string, DailyStats>();
    for (const entry of chunk) {
      const introduced = isIntroduced(entry);
      const did = homeDeck.get(entry.cid);
      if (did === undefined) continue;
      const day = revlogDay(entry.id, config, offset);
      const key = `${String(day)}/${String(did)}`;
      partial.set(key, applyAnswer(partial.get(key), { day, did, entry, introduced }));
    }

    await runCommand(db, ['dailyStats'], ctx.services.lock, async (tx) => {
      const repo = createRepo(tx);
      for (const [key, record] of partial) {
        const existing = await repo.get('dailyStats', [record.day, record.did]);
        await repo.put('dailyStats', addStats(existing, record));
        written.add(key);
      }
    });
    done += chunk.length;
    ctx.progress({ phase: REBUILD_PHASE, done, total });
    if (chunk.length < BULK_CHUNK) break;
  }
  return { revlog: done, records: written.size };
}
