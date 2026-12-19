// browse.bulk reposition {start, step, randomize?, shift?} (FR-094): Anki's Reposition. The
// selected new cards get the positions start, start + step, … in their current order (or in a
// random order), one position per note (D-42); other cards are ignored. With shift, the other new
// cards at or after `start` move up to make room. The collection's next position stays after
// every position used. One undoable command; no revlog entry (as in Anki).
import type { Card, CollectionConfig, MetaRecord } from '../../../../domain/model/types';
import { createRepo, type Repo } from '../../../store/repo';
import { runCommand } from '../../../store/tx';
import { collectionDb } from '../../collection';
import { createUndoLog, type UndoLog } from '../../undoLog';
import { argsRecord, invalidArg, selectedCards, type BulkRun } from '../commands';

export const name = 'reposition';

export interface RepositionArgs {
  start: number;
  step: number;
  randomize: boolean;
  shift: boolean;
}

function flag(record: Record<string, unknown>, key: string): boolean {
  const value = record[key];
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw invalidArg(key, `${key} must be true or false`);
  return value;
}

export function validate(args: unknown): RepositionArgs {
  const record = argsRecord(args);
  const { start, step } = record;
  if (typeof start !== 'number' || !Number.isSafeInteger(start) || start < 0) {
    throw invalidArg('start', 'start must be an integer ≥ 0');
  }
  if (typeof step !== 'number' || !Number.isSafeInteger(step) || step < 1) {
    throw invalidArg('step', 'step must be an integer ≥ 1');
  }
  return { start, step, randomize: flag(record, 'randomize'), shift: flag(record, 'shift') };
}

/** A new card's queue position: its due, or its original due while it is in a filtered deck. */
const positionOf = (card: Card): number => (card.odid !== 0 ? card.odue : card.due);
const withPosition = (card: Card, position: number): Card =>
  card.odid !== 0 ? { ...card, odue: position } : { ...card, due: position };

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
  return items;
}

const NEW_QUEUES = [0, -1, -2, -3];

/** Moves the other new cards at or after `start` up by `by`; returns how many moved. */
async function shiftOthers(repo: Repo, undo: UndoLog, start: number, by: number, skip: Set<number>, nowMs: number) {
  let moved = 0;
  for (const queue of NEW_QUEUES) {
    const range = IDBKeyRange.bound([queue, start], [queue, Number.POSITIVE_INFINITY]);
    for (const card of await repo.getAllFromIndex('cards', 'queueDue', range)) {
      if (card.type !== 0 || card.odid !== 0 || skip.has(card.id)) continue;
      undo.before('cards', card.id, card);
      await repo.save('cards', { ...card, due: card.due + by }, nowMs);
      moved += 1;
    }
  }
  return moved;
}

export async function run(bulk: BulkRun, args: RepositionArgs): Promise<number> {
  const { ctx, nowMs } = bulk;
  const db = await collectionDb(ctx.services);
  return runCommand(db, ['cards', 'meta', 'undo'], ctx.services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    const cards = (await selectedCards(repo, bulk.selection))
      .filter((card) => card.type === 0)
      .sort((a, b) => positionOf(a) - positionOf(b) || a.nid - b.nid || a.ord - b.ord);
    if (cards.length === 0) return 0;
    const nids = [...new Set(cards.map((card) => card.nid))];
    if (args.randomize) shuffle(nids, Math.random);
    const positions = new Map(nids.map((nid, i) => [nid, args.start + i * args.step]));
    const by = args.step * nids.length;

    const skip = new Set(cards.map((card) => card.id));
    const moved = args.shift ? await shiftOthers(repo, undo, args.start, by, skip, nowMs) : 0;
    let changed = 0;
    for (const card of cards) {
      const position = positions.get(card.nid) ?? args.start;
      if (positionOf(card) === position) continue;
      undo.before('cards', card.id, card);
      await repo.save('cards', withPosition(card, position), nowMs);
      changed += 1;
    }

    const meta: MetaRecord | undefined = await repo.get('meta', 'config');
    const config = meta?.value as CollectionConfig | undefined;
    if (meta && config) {
      const last = args.start + (nids.length - 1) * args.step;
      const shifted = args.shift && config.nextPos >= args.start ? config.nextPos + by : config.nextPos;
      const nextPos = Math.max(shifted, last + 1);
      if (nextPos !== config.nextPos) {
        undo.before('meta', 'config', meta);
        await repo.put('meta', { ...meta, value: { ...config, nextPos } });
      }
    }
    if (changed + moved > 0) {
      await undo.commit(repo, `browse.${bulk.name}`, nowMs, { action: bulk.name, mode: bulk.selection.mode, changed });
    }
    return changed;
  });
}
