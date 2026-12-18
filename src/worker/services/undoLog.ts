// Undo entries (spec §11.3): a command records, per touched record, its key and its full value
// before the change (null when the command created it), and stores the entry in the `undo` store
// inside its own transaction. The stack keeps the last UNDO_LIMIT entries. Applying an entry is
// IU-025: put every `before` back, delete every key whose `before` is null.
import type { RecordKey, StoreName, UndoEntry } from '../../domain/model/types';
import type { Repo } from '../store/repo';

export const UNDO_LIMIT = 30;

export interface UndoLog {
  /** Records the value of `store`/`key` before its first change in this command. */
  before(store: StoreName, key: RecordKey, value: unknown): void;
  /** Writes the entry and drops the oldest ones beyond UNDO_LIMIT. Call last in the command. */
  commit(repo: Repo, label: string, nowMs: number, extra?: Record<string, unknown>): Promise<UndoEntry>;
}

const id = (store: string, key: RecordKey): string => `${store}\u0000${JSON.stringify(key)}`;

export function createUndoLog(): UndoLog {
  const ops = new Map<string, UndoEntry['ops'][number]>();
  return {
    before(store, key, value) {
      const k = id(store, key);
      if (!ops.has(k)) ops.set(k, { store, key, before: value ?? null });
    },
    async commit(repo, label, nowMs, extra) {
      const entry: UndoEntry = { label, ops: [...ops.values()], created: nowMs };
      if (extra) entry.extra = extra;
      await repo.put('undo', entry);
      const count = await repo.count('undo');
      if (count > UNDO_LIMIT) {
        for (const old of await repo.getAll('undo', null, count - UNDO_LIMIT)) {
          if (old.seq !== undefined) await repo.delete('undo', old.seq);
        }
      }
      return entry;
    },
  };
}
