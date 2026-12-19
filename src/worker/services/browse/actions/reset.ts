// browse.bulk reset {restorePosition?, resetCounts?} (FR-094): Anki's Reset (Forget). The selected
// cards go back to the new queue: out of a filtered deck, interval and ease cleared, the FSRS
// memory state removed, and a manual revlog entry (ease 0, ivl 0) marks the reset, which the FSRS
// history (BR-039) and the introduced count (BR-071) read. With restorePosition (default, as in
// Anki) a card goes back to the original position it had before it left the new queue, if one is
// stored (extra.originalPosition, written by setDue); otherwise to the end of the new queue, one
// position per note (D-42). resetCounts also sets reps and lapses to 0. One undoable command.
import type { Card, CollectionConfig, DailyStats, MetaRecord, RevlogEntry } from '../../../../domain/model/types';
import { applyAnswer, revlogDay } from '../../../../domain/stats/aggregate';
import { createReader, createRepo } from '../../../store/repo';
import { runCommand } from '../../../store/tx';
import { collectionDb, deviceEnv } from '../../collection';
import { readConfig } from '../../queue';
import { createUndoLog } from '../../undoLog';
import { argsRecord, invalidArg, selectedCards, type BulkRun } from '../commands';

export const name = 'reset';

export interface ResetArgs {
  restorePosition: boolean;
  resetCounts: boolean;
}

function flag(record: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const value = record[key];
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw invalidArg(key, `${key} must be true or false`);
  return value;
}

export function validate(args: unknown): ResetArgs {
  const record = argsRecord(args);
  return { restorePosition: flag(record, 'restorePosition', true), resetCounts: flag(record, 'resetCounts', false) };
}

/** The card without the stored original position (and without an empty `extra`). */
function withoutPosition(card: Card): Card {
  if (card.extra?.originalPosition === undefined) return card;
  const rest = { ...card.extra };
  delete rest.originalPosition;
  const next: Card = { ...card, extra: rest };
  if (Object.keys(rest).length === 0) delete next.extra;
  return next;
}

export async function run(bulk: BulkRun, args: ResetArgs): Promise<number> {
  const { ctx, nowMs } = bulk;
  const db = await collectionDb(ctx.services);
  const config = await readConfig(createReader(db));
  const offset = deviceEnv.timezoneOffset(nowMs);

  return runCommand(db, ['cards', 'revlog', 'dailyStats', 'meta', 'undo'], ctx.services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    const cards = (await selectedCards(repo, bulk.selection)).sort((a, b) => a.nid - b.nid || a.ord - b.ord);
    if (cards.length === 0) return 0;
    const meta: MetaRecord | undefined = await repo.get('meta', 'config');
    const current = (meta?.value as CollectionConfig | undefined) ?? config;
    let nextPos = current.nextPos;
    const positions = new Map<number, number>();
    const endPosition = (nid: number): number => {
      let position = positions.get(nid);
      if (position === undefined) {
        position = nextPos;
        nextPos += 1;
        positions.set(nid, position);
      }
      return position;
    };

    const revlogIds = await repo.nextIds('revlog', nowMs, cards.length);
    for (const [i, card] of cards.entries()) {
      const stored = card.extra?.originalPosition;
      const due = args.restorePosition && typeof stored === 'number' ? stored : endPosition(card.nid);
      const home = card.odid !== 0 ? card.odid : card.did;
      const next: Card = {
        ...withoutPosition(card),
        did: home,
        odid: 0,
        odue: 0,
        type: 0,
        queue: 0,
        due,
        ivl: 0,
        factor: 0,
        left: 0,
        ...(args.resetCounts ? { reps: 0, lapses: 0 } : {}),
      };
      delete next.fsrs;
      undo.before('cards', card.id, card);
      await repo.save('cards', next, nowMs);

      const entry: RevlogEntry = {
        id: revlogIds[i] ?? nowMs + i,
        cid: card.id,
        ease: 0,
        ivl: 0,
        lastIvl: card.ivl,
        factor: 0,
        time: 0,
        type: 4,
      };
      undo.before('revlog', entry.id, null);
      await repo.put('revlog', entry);
      const fact = { day: revlogDay(entry.id, config, offset), did: home, entry, introduced: false };
      const key: [number, number] = [fact.day, fact.did];
      const stats: DailyStats | undefined = await repo.get('dailyStats', key);
      undo.before('dailyStats', key, stats ?? null);
      await repo.put('dailyStats', applyAnswer(stats, fact));
    }
    if (meta && nextPos !== current.nextPos) {
      undo.before('meta', 'config', meta);
      await repo.put('meta', { ...meta, value: { ...current, nextPos } });
    }
    await undo.commit(repo, `browse.${bulk.name}`, nowMs, {
      action: bulk.name,
      mode: bulk.selection.mode,
      changed: cards.length,
    });
    return cards.length;
  });
}
