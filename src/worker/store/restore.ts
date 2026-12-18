// Restore targets (BR-066, plan IU-016): a restore writes into a new collection database
// `recall-<timestamp>` that is not active until the pointer names it. These helpers create that
// database, delete it when the restore fails, and delete the previous database after the switch.
import { deleteDB, type IDBPDatabase } from 'idb';
import { prepareCollection } from './migrations';
import { COLLECTION_PREFIX } from './pointer';

export interface RestoreTarget {
  name: string;
  db: IDBPDatabase;
}

async function existingNames(): Promise<Set<string>> {
  if (typeof indexedDB.databases !== 'function') return new Set();
  return new Set((await indexedDB.databases()).map((d) => d.name ?? ''));
}

/** Creates the empty target database at the current schema version; its name is new. */
export async function createRestoreTarget(nowMs: number, active: string | null): Promise<RestoreTarget> {
  const taken = await existingNames();
  if (active) taken.add(active);
  let stamp = nowMs;
  while (taken.has(`${COLLECTION_PREFIX}${String(stamp)}`)) stamp += 1;
  const name = `${COLLECTION_PREFIX}${String(stamp)}`;
  return { name, db: await prepareCollection(name) };
}

/**
 * Deletes a database after closing our connection to it. Waits at most `waitMs` when another
 * connection blocks the deletion; the database is then deleted at the next start (BR-066).
 */
export async function deleteCollectionDatabase(name: string, db?: IDBPDatabase, waitMs = 5000): Promise<boolean> {
  db?.close();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      resolve(false);
    }, waitMs);
  });
  try {
    return await Promise.race([deleteDB(name).then(() => true), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
