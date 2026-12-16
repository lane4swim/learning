import { openDB, type IDBPDatabase, type IDBPTransaction } from 'idb';
import { RecallError, toRecallError } from '../../shared/errors';

/**
 * A database schema: IndexedDB version = app schema version (§8.9). The collection schema
 * itself is defined by src/worker/store/schema.ts (IU-003).
 */
export interface DatabaseSchema {
  version: number;
  upgrade(db: IDBPDatabase, oldVersion: number, transaction: IDBPTransaction<unknown, string[], 'versionchange'>): void;
}

/**
 * Opens a database at the schema's version. A database upgraded by a newer app fails with
 * DB_VERSION_NEWER and is left unchanged (§8.9, §13.4). The connection closes itself when a
 * newer tab upgrades or deletes the database, so it never blocks that tab.
 */
export async function openDatabase(name: string, schema: DatabaseSchema): Promise<IDBPDatabase> {
  try {
    const db = await openDB(name, schema.version, {
      upgrade(database, oldVersion, _newVersion, transaction) {
        schema.upgrade(database, oldVersion, transaction);
      },
      blocking() {
        db.close();
      },
    });
    return db;
  } catch (error) {
    const coded = toRecallError(error);
    if (coded.code === 'DB_VERSION_NEWER') {
      throw new RecallError('DB_VERSION_NEWER', `Database ${name} was upgraded by a newer app version`);
    }
    throw coded;
  }
}
