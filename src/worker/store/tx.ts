// Repository command helper, spec §8.4.3 rules 1–4.
import type { IDBPDatabase, IDBPTransaction } from 'idb';
import { toRecallError } from '../../shared/errors';

/** The writer lock as seen by a command: throws DB_LOCKED_ELSEWHERE in a read-only instance. */
export interface WriterGuard {
  assertWriter(): void;
}

export type CommandTransaction = IDBPTransaction<unknown, string[], 'readwrite'>;

let writes = 0;

/**
 * Changes whenever a write transaction of this instance starts or ends, so a cache of derived
 * data can tell that the stores may have changed since it was filled (#62). Writes of another
 * instance (tab) are not seen: only the writer instance may cache.
 */
export function writeVersion(): number {
  return writes;
}

/** Marks a write outside runCommand (migrations). */
export function noteWrite(): void {
  writes += 1;
}

/** Largest number of records per request batch in bulk writes (§8.4.3 rule 4). */
export const BULK_CHUNK = 2000;

/**
 * Runs one user command in one readwrite transaction over all stores it touches (rule 1) and
 * resolves only after the transaction's `complete` event (rule 3, FR-003). If any request fails
 * or `fn` throws, the transaction is aborted and no store is changed.
 *
 * `fn` must await nothing but requests of `tx` (rule 2, IOS-02): WebKit commits a transaction as
 * soon as no request is pending. Render, hash and parse before or after the command.
 */
export async function runCommand<R>(
  db: IDBPDatabase,
  stores: string[],
  guard: WriterGuard,
  fn: (tx: CommandTransaction) => Promise<R> | R,
): Promise<R> {
  guard.assertWriter();
  const tx = db.transaction(stores, 'readwrite', { durability: 'strict' });
  const done = tx.done;
  done.catch(() => undefined);
  writes += 1;
  try {
    const result = await fn(tx);
    await done;
    return result;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // Already aborted by the failed request.
    }
    throw toRecallError(error);
  } finally {
    writes += 1;
  }
}
