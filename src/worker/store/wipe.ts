// Wipe (API-026, FR-008 Danger zone): deletes every recall-* database and every CacheStorage cache
// except the app's precache. The databases are found with indexedDB.databases(), or, where that
// does not exist, from the names the pointer knows. Another tab's connections close on
// `versionchange` (db.ts), so a delete waits for them instead of failing.
import { deleteDB } from 'idb';
import { BACKUPS_DB, COLLECTION_PREFIX, META_DB, readPointer } from './pointer';

/** The service worker's precache (src/sw/routes/precache.ts); it holds the app, not user data. */
const PRECACHE_PREFIX = 'recall-precache-';

async function databaseNames(active: string | null): Promise<string[]> {
  if (typeof indexedDB.databases === 'function') {
    const list = await indexedDB.databases();
    return list
      .map((info) => info.name)
      .filter((name): name is string => typeof name === 'string' && name.startsWith(COLLECTION_PREFIX));
  }
  const pointer = await readPointer();
  return [...new Set([active, pointer?.db, BACKUPS_DB, META_DB].filter((n): n is string => typeof n === 'string'))];
}

/** Deletes the recall-* databases; recall-meta (the pointer) goes last. Returns the names deleted. */
export async function deleteRecallDatabases(active: string | null): Promise<string[]> {
  const names = await databaseNames(active);
  const ordered = [...names.filter((n) => n !== META_DB), ...names.filter((n) => n === META_DB)];
  for (const name of ordered) await deleteDB(name);
  return ordered;
}

/** Deletes every cache except the precache. Returns the names deleted. */
export async function deleteUserCaches(): Promise<string[]> {
  if (typeof caches === 'undefined') return [];
  const names = (await caches.keys()).filter((name) => !name.startsWith(PRECACHE_PREFIX));
  await Promise.all(names.map((name) => caches.delete(name)));
  return names;
}
