// Read-only media access for the service worker (FR-061, §7.3): pointer → active collection
// database → `media` store. Databases are opened without a version, so this never creates,
// upgrades or deletes one (an open that would create a database is aborted), and every
// connection is closed again: the service worker holds nothing that could block an upgrade.
import type { MediaFile } from '../../domain/model/types';
import { META_DB, type Pointer } from './pointer';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => {
      resolve(req.result);
    };
    req.onerror = () => {
      reject(req.error ?? new Error('IndexedDB request failed'));
    };
  });
}

/** Opens an existing database at its current version; null if it does not exist. */
function openExisting(name: string): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    let missing = false;
    const req = indexedDB.open(name);
    req.onupgradeneeded = () => {
      // Only a database that did not exist gets an upgrade here: abort, so it is not created.
      missing = true;
      req.transaction?.abort();
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };
    req.onerror = (event) => {
      if (missing) {
        event.preventDefault();
        resolve(null);
      } else {
        reject(req.error ?? new Error(`Cannot open ${name}`));
      }
    };
    req.onblocked = () => {
      resolve(null);
    };
  });
}

async function readOne<T>(dbName: string, store: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openExisting(dbName);
  if (!db) return undefined;
  try {
    if (!db.objectStoreNames.contains(store)) return undefined;
    return (await request(db.transaction(store, 'readonly').objectStore(store).get(key))) as T | undefined;
  } finally {
    db.close();
  }
}

function isPointer(value: unknown): value is Pointer {
  return typeof value === 'object' && value !== null && 'db' in value && typeof value.db === 'string';
}

/** The stored media file `name` of the active collection, or null. */
export async function readMedia(name: string): Promise<MediaFile | null> {
  const pointer = await readOne<unknown>(META_DB, 'pointer', 'active');
  if (!isPointer(pointer)) return null;
  const file = await readOne<MediaFile>(pointer.db, 'media', name);
  return file ?? null;
}
