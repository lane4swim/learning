// Undo (API-014, FR-077, spec §11.3). Each command writes one entry with the value of every record
// it changed before the change (undoLog.ts). Undo takes the newest entry and, in one transaction,
// puts every `before` back, deletes what the command created and removes the entry. The daily
// aggregate of an answer is inverted with the answer's revlog entry (IU-035 invertAnswer), so
// changes made to the record outside the stack since the answer are kept.
import type { Card, DailyStats, StoreName, UndoEntry } from '../../domain/model/types';
import { invertAnswer, type AnswerFact } from '../../domain/stats/aggregate';
import type { WorkerServices } from '../rpc/types';
import { createReader, createRepo, type Repo } from '../store/repo';
import { runCommand } from '../store/tx';
import { collectionDb } from './collection';

export interface UndoResult {
  /** The label of the undone command (the RPC method name, e.g. `study.answer`). */
  label: string;
  /** The card the undone command was about, to show it again (answers and single-card actions). */
  restoredCard?: number;
}

type Op = UndoEntry['ops'][number];

/** The newest entry, or undefined when the stack is empty. */
function newest(entries: readonly UndoEntry[]): UndoEntry | undefined {
  return entries.reduce<UndoEntry | undefined>((top, e) => (top && (top.seq ?? 0) > (e.seq ?? 0) ? top : e), undefined);
}

/**
 * Empties the undo stack inside the caller's transaction (spec §11.3: import, note type structure
 * changes and restore). The transaction must include the `undo` store.
 */
export async function clearUndo(repo: Repo): Promise<void> {
  for (const entry of await repo.getAll('undo')) {
    if (entry.seq !== undefined) await repo.delete('undo', entry.seq);
  }
}

/** The label of the command undo would revert, or null when there is nothing to undo. */
export async function peekUndo(services: WorkerServices): Promise<{ label: string } | null> {
  const top = newest(await createReader(await collectionDb(services)).getAll('undo'));
  return top ? { label: top.label } : null;
}

const sameKey = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * The inverted daily aggregate of an answer (BR-071), when the entry holds one: the revlog entry
 * the answer created, the card before the answer and the day record key [day, did].
 */
async function invertedStats(
  repo: Repo,
  entry: UndoEntry,
  op: Op,
): Promise<{ key: [number, number]; record: DailyStats | undefined } | null> {
  const revlogOp = entry.ops.find((o) => o.store === 'revlog' && o.before === null);
  const cardId = entry.extra?.cardId;
  const cardOp = entry.ops.find((o) => o.store === 'cards' && sameKey(o.key, cardId));
  if (!revlogOp || !cardOp || !Array.isArray(op.key) || op.key.length !== 2) return null;
  const revlog = await repo.get('revlog', revlogOp.key);
  const key = op.key as [number, number];
  const current = await repo.get('dailyStats', key);
  if (!revlog || !current) return null;
  const fact: AnswerFact = {
    day: key[0],
    did: key[1],
    entry: revlog,
    introduced: (cardOp.before as Card).type === 0,
  };
  return { key, record: invertAnswer(current, fact) };
}

/** undo (API-014): reverts the newest command; null when the stack is empty. */
export async function undoLast(services: WorkerServices): Promise<UndoResult | null> {
  const db = await collectionDb(services);
  const peeked = newest(await createReader(db).getAll('undo'));
  if (!peeked) return null;
  const stores = [...new Set<string>([...peeked.ops.map((op) => op.store), 'undo'])];

  return runCommand(db, stores, services.lock, async (tx) => {
    const repo = createRepo(tx);
    const entry = newest(await repo.getAll('undo'));
    // Another command may have run between reading and locking; undo what is newest now, if this
    // transaction covers its stores, else nothing (the caller can ask again).
    if (!entry || entry.ops.some((op) => !stores.includes(op.store))) return null;

    // Aggregates first: inverting reads the revlog entry the undo deletes below.
    const stats = new Map<string, { key: [number, number]; record: DailyStats | undefined }>();
    for (const op of entry.ops) {
      if (op.store !== 'dailyStats') continue;
      const inverted = await invertedStats(repo, entry, op);
      if (inverted) stats.set(JSON.stringify(op.key), inverted);
    }

    for (const op of entry.ops) {
      const store = op.store as StoreName;
      const inverted = op.store === 'dailyStats' ? stats.get(JSON.stringify(op.key)) : undefined;
      if (inverted) {
        if (inverted.record) await repo.put('dailyStats', inverted.record);
        else await repo.delete('dailyStats', inverted.key);
      } else if (op.before === null) {
        await repo.delete(store, op.key);
      } else {
        await repo.put(store, op.before as never);
      }
    }
    if (entry.seq !== undefined) await repo.delete('undo', entry.seq);

    const result: UndoResult = { label: entry.label };
    const cardId = entry.extra?.cardId;
    if (typeof cardId === 'number') result.restoredCard = cardId;
    return result;
  });
}
