// Typed repository over the collection stores (§8.4.1/§8.4.2). Writes go through a command
// transaction from runCommand (tx.ts); reads may use the database directly.
import type { IDBPDatabase } from 'idb';
import { modSeconds, nextIds } from '../../../domain/model/ids';
import { MOD_STORES, type CollectionStores, type RecordKey, type StoreName } from '../../../domain/model/types';
import type { CommandTransaction } from '../tx';
import { withoutDropped } from './extra';

type Key = RecordKey;
type Query = Key | IDBKeyRange;
type IdStore = 'decks' | 'presets' | 'notetypes' | 'notes' | 'cards' | 'revlog';

const modStores = new Set<StoreName>(MOD_STORES);

export interface Reader {
  get<S extends StoreName>(store: S, key: Key): Promise<CollectionStores[S] | undefined>;
  getAll<S extends StoreName>(store: S, query?: Query | null, count?: number): Promise<Array<CollectionStores[S]>>;
  getAllFromIndex<S extends StoreName>(
    store: S,
    index: string,
    query?: Query | null,
    count?: number,
  ): Promise<Array<CollectionStores[S]>>;
  count(store: StoreName, query?: Query | null): Promise<number>;
}

export interface Repo extends Reader {
  /** Writes the record as given (minus `usn`). Use for derived or bookkeeping records. */
  put<S extends StoreName>(store: S, record: CollectionStores[S]): Promise<Key>;
  /** Writes a changed record: stamps `mod` (epoch seconds, FR-004) where the store has it, never `usn`. */
  save<S extends StoreName>(store: S, record: CollectionStores[S], nowMs: number): Promise<CollectionStores[S]>;
  delete(store: StoreName, key: Query): Promise<void>;
  /** New ids above the store's highest key (FR-006), read inside this command's transaction. */
  nextIds(store: IdStore, nowMs: number, count?: number): Promise<number[]>;
}

type AnyStore = {
  get(key: Query): Promise<unknown>;
  getAll(query?: Query | null, count?: number): Promise<unknown[]>;
  count(query?: Query | null): Promise<number>;
  index(name: string): { getAll(query?: Query | null, count?: number): Promise<unknown[]> };
};

function reader(store: (name: StoreName) => AnyStore): Reader {
  return {
    get: async (name, key) => (await store(name).get(key)) as never,
    getAll: async (name, query, count) => (await store(name).getAll(query, count)) as never,
    getAllFromIndex: async (name, index, query, count) =>
      (await store(name).index(index).getAll(query, count)) as never,
    count: (name, query) => store(name).count(query),
  };
}

/** Read access outside a command (each call is its own read-only transaction). */
export function createReader(db: IDBPDatabase): Reader {
  return reader((name) => db.transaction(name, 'readonly').store);
}

/** Read and write access inside a command transaction (one transaction per command, §8.4.3). */
export function createRepo(tx: CommandTransaction): Repo {
  const store = (name: StoreName) => tx.objectStore(name);
  return {
    ...reader((name) => store(name)),
    put: (name, record) => store(name).put(withoutDropped(record)) as Promise<Key>,
    async save(name, record, nowMs) {
      const clean = withoutDropped(record);
      const saved = modStores.has(name) ? { ...clean, mod: modSeconds(nowMs) } : clean;
      await store(name).put(saved);
      return saved;
    },
    delete: (name, key) => store(name).delete(key),
    async nextIds(name, nowMs, count = 1) {
      const last = await store(name).openCursor(null, 'prev');
      const lastId = typeof last?.key === 'number' ? last.key : undefined;
      return nextIds(nowMs, lastId, count);
    },
  };
}
