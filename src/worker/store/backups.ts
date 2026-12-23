// All access to the `recall-backups` database (§8.4.1, ENT-Backup): stored backup files and the
// backup status. It is separate from the collection so that a damaged collection database does
// not take its backups with it. Each call opens and closes its own connection: backups are rare,
// and a long-lived connection would block a wipe (FR-124).
import { openDB, type IDBPDatabase } from 'idb';
import { openDatabase, type DatabaseSchema } from './db';
import { BACKUPS_DB } from './pointer';

/** §8.4.1 kinds, plus pre-bulk and pre-upgrade for the other FR-117 triggers. */
export type BackupKind = 'auto' | 'manual' | 'pre-restore' | 'pre-bulk' | 'pre-upgrade';

export interface StoredBackup {
  /** Key; the §8.5 file name, with -2, -3 … when two backups share a minute. */
  file: string;
  created: number;
  kind: BackupKind;
  size: number;
  includesMedia: boolean;
  blob: Blob;
}

export type BackupMeta = Omit<StoredBackup, 'blob'>;

export interface BackupError {
  code: string;
  kind: BackupKind;
  at: number;
}

/** Status record (key 'status' in the `state` store). */
export interface BackupState {
  /** First use of automatic backups; the reminder counts from here until a file is saved. */
  since: number;
  lastSaved: number | null;
  lastError: BackupError | null;
}

const BACKUPS = 'backups';
const STATE = 'state';
const STATE_KEY = 'status';

const SCHEMA: DatabaseSchema = {
  version: 1,
  upgrade(db, oldVersion) {
    if (oldVersion < 1) {
      db.createObjectStore(BACKUPS, { keyPath: 'file' });
      db.createObjectStore(STATE);
    }
  },
};

async function withDb<T>(fn: (db: IDBPDatabase) => Promise<T>): Promise<T> {
  const db = await openDatabase(BACKUPS_DB, SCHEMA);
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

/** The suffix number of a de-duplicated name (`…-0900-2.rekal` → 2, also `.recall`, D-74), else 1. */
function suffix(file: string): number {
  const match = /-(\d+)\.(?:rekal|recall)$/.exec(file);
  return match && /-\d{4}-\d+\.(?:rekal|recall)$/.test(file) ? Number(match[1]) : 1;
}

function newestFirst(a: BackupMeta, b: BackupMeta): number {
  return b.created - a.created || suffix(b.file) - suffix(a.file) || (a.file < b.file ? 1 : -1);
}

export const backupsStore = {
  /** Adds a backup; fails with ConstraintError if the name exists. */
  put(record: StoredBackup): Promise<void> {
    return withDb(async (db) => {
      await db.add(BACKUPS, record);
    });
  },
  has(file: string): Promise<boolean> {
    return withDb(async (db) => (await db.getKey(BACKUPS, file)) !== undefined);
  },
  get(file: string): Promise<StoredBackup | undefined> {
    return withDb(async (db) => (await db.get(BACKUPS, file)) as StoredBackup | undefined);
  },
  /** Metadata of every backup, newest first; blobs are left out. */
  list(): Promise<BackupMeta[]> {
    return withDb(async (db) => {
      const records = (await db.getAll(BACKUPS)) as StoredBackup[];
      return records
        .map(({ file, created, kind, size, includesMedia }): BackupMeta => ({
          file,
          created,
          kind,
          size,
          includesMedia,
        }))
        .sort(newestFirst);
    });
  },
  delete(files: readonly string[]): Promise<void> {
    if (files.length === 0) return Promise.resolve();
    return withDb(async (db) => {
      const tx = db.transaction(BACKUPS, 'readwrite');
      await Promise.all([...files.map((file) => tx.store.delete(file)), tx.done]);
    });
  },
  readState(): Promise<BackupState | undefined> {
    return withDb(async (db) => (await db.get(STATE, STATE_KEY)) as BackupState | undefined);
  },
  writeState(state: BackupState): Promise<void> {
    return withDb(async (db) => {
      await db.put(STATE, state, STATE_KEY);
    });
  },
};

export type BackupsStore = typeof backupsStore;

/**
 * Opens a collection database at the version it has on disk, without upgrading it: the
 * pre-upgrade backup (§8.9) reads it before the migration runs. The caller closes it.
 */
export function openAsIs(name: string): Promise<IDBPDatabase> {
  return openDB(name);
}
