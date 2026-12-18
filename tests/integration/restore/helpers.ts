// Shared setup for the restore integration tests (plan IU-016): profiles under fake-indexeddb, the
// io methods as the worker calls them, and snapshots of everything a restore could change.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { methods } from '../../../src/worker/rpc/methods/io';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb, openCollection } from '../../../src/worker/services/collection';
import type { StorageStatus } from '../../../src/worker/services/storage';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { readPointer, resolveActiveDatabase } from '../../../src/worker/store/pointer';
import { RecallError } from '../../../src/shared/errors';

export const STORES = [
  'meta',
  'decks',
  'presets',
  'notetypes',
  'notes',
  'cards',
  'revlog',
  'dailyStats',
  'media',
  'undo',
] as const;

export interface Profile {
  services: WorkerServices;
  /** What storage.status() reports; tests lower the quota. */
  storage: StorageStatus;
}

/** A new browser profile: pointer and stock collection as the app's startup creates them. */
export async function newProfile(now = Date.now()): Promise<Profile> {
  closeCollectionDb();
  globalThis.indexedDB = new IDBFactory();
  const storage: StorageStatus = { persisted: true, usage: 0, quota: 10 * 1024 ** 3 };
  const services = {
    lock: { state: 'writer', assertWriter: () => undefined },
    storage: { status: () => Promise.resolve(storage) },
    activeDatabase: null,
  } as unknown as WorkerServices;
  const active = await resolveActiveDatabase({ now });
  (await prepareCollection(active.name ?? '')).close();
  services.activeDatabase = active.name;
  await openCollection(services);
  return { services, storage };
}

export interface CallOptions {
  /** Throws CANCELLED at the n-th throwIfCancelled call (1-based). */
  cancelAt?: number;
  progress?: Array<{ phase: string; done: number; total: number }>;
}

export function ctxFor(services: WorkerServices, options: CallOptions = {}): MethodContext {
  let checks = 0;
  return {
    services,
    signal: new AbortController().signal,
    progress: (p) => options.progress?.push({ phase: p.phase, done: p.done, total: p.total }),
    throwIfCancelled: () => {
      checks += 1;
      if (options.cancelAt !== undefined && checks >= options.cancelAt) {
        throw new RecallError('CANCELLED', 'cancelled by the test');
      }
    },
  };
}

export function call<T>(method: string, params: unknown, ctx: MethodContext): Promise<T> {
  const fn = methods[method];
  if (!fn) return Promise.reject(new Error(`${method} is not registered`));
  return Promise.resolve().then(() => fn(params, ctx) as T);
}

export function fileOf(bytes: Uint8Array, name = 'backup.recall'): File {
  return new File([bytes as BlobPart], name, { type: 'application/zip' });
}

export async function databaseNames(): Promise<string[]> {
  return (await indexedDB.databases()).map((d) => d.name ?? '').sort();
}

async function blobHex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Every record of every store of a database; media blobs as their SHA-256. */
export async function dump(name: string): Promise<Record<string, unknown[]>> {
  const db = await openDB(name);
  try {
    const out: Record<string, unknown[]> = {};
    for (const store of STORES) {
      const records = (await db.getAll(store)) as Array<Record<string, unknown>>;
      out[store] =
        store === 'media'
          ? await Promise.all(
              records.map(async ({ blob, ...rest }) => ({ ...rest, sha256: await blobHex(blob as Blob) })),
            )
          : records;
    }
    return out;
  } finally {
    db.close();
  }
}

/** The whole visible state: database names, pointer, and the active database's records. */
export async function state(services: WorkerServices): Promise<unknown> {
  closeCollectionDb();
  const pointer = await readPointer();
  return {
    names: await databaseNames(),
    pointer: pointer?.db ?? null,
    active: services.activeDatabase,
    records: services.activeDatabase ? await dump(services.activeDatabase) : null,
  };
}

export { collectionDb };
