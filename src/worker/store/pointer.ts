// Active-database pointer and startup cleanup (BR-066, spec §8.4.1).
import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import { openDatabase, type DatabaseSchema } from './db';

export const META_DB = 'recall-meta';
export const BACKUPS_DB = 'recall-backups';
export const COLLECTION_PREFIX = 'recall-';

export interface Pointer {
  key: 'active';
  db: string;
  switchedAt: number;
}

export interface ActiveDatabase {
  /** Name of the active collection database; null for a read-only instance on a profile without a pointer. */
  name: string | null;
  created: boolean;
  /** Leftover databases removed at this start (unfinished restores). */
  deleted: string[];
}

export interface ResolveOptions {
  /** Epoch ms, used for the new database name and switchedAt. */
  now: number;
  /** Creates (or upgrades) the active database. Without it, the database is created on first open. */
  schema?: DatabaseSchema;
  /** Only the writer creates the pointer and deletes leftovers. Default true. */
  writer?: boolean;
}

function openMeta(): Promise<IDBPDatabase> {
  return openDB(META_DB, 1, {
    upgrade(db) {
      db.createObjectStore('pointer', { keyPath: 'key' });
    },
  });
}

function isPointer(value: unknown): value is Pointer {
  return (
    typeof value === 'object' &&
    value !== null &&
    'key' in value &&
    value.key === 'active' &&
    'db' in value &&
    typeof value.db === 'string'
  );
}

async function existingDatabases(): Promise<string[] | null> {
  if (typeof indexedDB.databases !== 'function') return null;
  const list = await indexedDB.databases();
  return list.map((info) => info.name).filter((name): name is string => typeof name === 'string');
}

function isCollectionName(name: string): boolean {
  return name.startsWith(COLLECTION_PREFIX) && name !== META_DB && name !== BACKUPS_DB;
}

export async function readPointer(): Promise<Pointer | null> {
  const names = await existingDatabases();
  if (names && !names.includes(META_DB)) return null; // do not create recall-meta just to read it
  const meta = await openMeta();
  try {
    const value: unknown = await meta.get('pointer', 'active');
    return isPointer(value) ? value : null;
  } finally {
    meta.close();
  }
}

/** Points recall-meta at `db` in one small transaction (BR-066). Confirms after `complete`. */
export async function writePointer(db: string, now: number): Promise<Pointer> {
  const pointer: Pointer = { key: 'active', db, switchedAt: now };
  const meta = await openMeta();
  try {
    const tx = meta.transaction('pointer', 'readwrite', { durability: 'strict' });
    await Promise.all([tx.store.put(pointer), tx.done]);
    return pointer;
  } finally {
    meta.close();
  }
}

/**
 * Resolves the active collection database at startup (BR-066):
 * - with a pointer: that database is active;
 * - with no pointer and no collection: a new recall-<now> database and the pointer are created;
 * - with no pointer but existing recall-* collections: the newest one is adopted and nothing is
 *   deleted at this start, because data is never removed automatically (NFR-AVAIL-003);
 * - every other recall-* database except recall-backups and recall-meta is an unfinished restore
 *   and is deleted.
 */
export async function resolveActiveDatabase({ now, schema, writer = true }: ResolveOptions): Promise<ActiveDatabase> {
  const pointer = await readPointer();
  if (!writer) return { name: pointer?.db ?? null, created: false, deleted: [] };

  const names = await existingDatabases();
  const collections = (names ?? []).filter(isCollectionName);
  let created = false;
  let adopted = false;
  let name: string;

  if (pointer) {
    name = pointer.db;
  } else if (collections.length > 0) {
    name = [...collections].sort().at(-1) ?? `${COLLECTION_PREFIX}${String(now)}`;
    adopted = true;
    await writePointer(name, now);
  } else {
    name = `${COLLECTION_PREFIX}${String(now)}`;
    created = true;
    await writePointer(name, now);
  }

  if (schema) (await openDatabase(name, schema)).close();

  const deleted: string[] = [];
  if (!adopted && names) {
    for (const leftover of collections) {
      if (leftover === name) continue;
      await deleteDB(leftover);
      deleted.push(leftover);
    }
  }
  return { name, created, deleted };
}
