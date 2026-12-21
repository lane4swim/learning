// Chunked reads for the search executor (BR-070, plan IU-034). Each call is one read-only
// transaction that awaits only its own IndexedDB requests (§8.4.3); requests of a batch are
// issued together so the engine pipelines them. Primary scans resume after the last key read.
import type { IDBPDatabase } from 'idb';
import type { KeyRange, KeyValue } from '../../../domain/search/compile';

type Store = 'notes' | 'cards' | 'revlog';
type IndexName = 'sched' | 'queueDue' | 'flags' | 'tags' | 'mid' | 'primary';

function toIdbRange(range: KeyRange): IDBKeyRange | null {
  const { lower, upper } = range;
  if (lower !== undefined && upper !== undefined) {
    return IDBKeyRange.bound(lower, upper, range.lowerOpen === true, range.upperOpen === true);
  }
  if (lower !== undefined) return IDBKeyRange.lowerBound(lower, range.lowerOpen === true);
  if (upper !== undefined) return IDBKeyRange.upperBound(upper, range.upperOpen === true);
  return null;
}

/** Primary keys of the records in the ranges of an index (or of the store), deduplicated, ascending. */
export async function readKeys(
  db: IDBPDatabase,
  store: Store,
  index: IndexName,
  ranges: readonly KeyRange[],
): Promise<number[]> {
  const tx = db.transaction(store);
  const source = index === 'primary' ? tx.store : tx.store.index(index);
  const parts = await Promise.all(ranges.map((r) => source.getAllKeys(toIdbRange(r)) as Promise<number[]>));
  await tx.done;
  if (parts.length === 1) return parts[0] ?? [];
  return [...new Set(parts.flat())].sort((a, b) => a - b);
}

/** Number of index entries in the ranges (an estimate when ranges overlap or an entry is multi-valued). */
export async function countKeys(
  db: IDBPDatabase,
  store: Store,
  index: IndexName,
  ranges: readonly KeyRange[],
): Promise<number> {
  const tx = db.transaction(store);
  const source = index === 'primary' ? tx.store : tx.store.index(index);
  const counts = await Promise.all(ranges.map((r) => source.count(toIdbRange(r))));
  await tx.done;
  return counts.reduce((a, b) => a + b, 0);
}

/** The distinct keys of an index, in key order (one cursor step per distinct key). */
export async function distinctKeys(db: IDBPDatabase, store: Store, index: string): Promise<KeyValue[]> {
  const tx = db.transaction(store);
  const keys: KeyValue[] = [];
  let cursor = await tx.store.index(index).openKeyCursor(null, 'nextunique');
  while (cursor) {
    keys.push(cursor.key as KeyValue);
    cursor = await cursor.continue();
  }
  await tx.done;
  return keys;
}

/** Up to `count` records after the key `after` (exclusive) in key order, or before it for 'prev'. */
export async function scanChunk<T>(
  db: IDBPDatabase,
  store: Store,
  options: { after?: number; count: number; direction: 'next' | 'prev' },
): Promise<T[]> {
  const { after, count, direction } = options;
  if (direction === 'next') {
    const range = after === undefined ? null : IDBKeyRange.lowerBound(after, true);
    return (await db.getAll(store, range, count)) as T[];
  }
  const tx = db.transaction(store);
  const records: T[] = [];
  let cursor = await tx.store.openCursor(after === undefined ? null : IDBKeyRange.upperBound(after, true), 'prev');
  while (cursor && records.length < count) {
    records.push(cursor.value as T);
    if (records.length < count) cursor = await cursor.continue();
  }
  await tx.done;
  return records;
}

/**
 * The next `count` primary keys after `after` (exclusive), ascending or descending: the key-only
 * counterpart of scanChunk, for walking a store in key order without reading it all at once.
 */
export async function scanKeyChunk(
  db: IDBPDatabase,
  store: Store,
  options: { after?: number; count: number; direction: 'next' | 'prev' },
): Promise<number[]> {
  const { after, count, direction } = options;
  if (direction === 'next') {
    const range = after === undefined ? null : IDBKeyRange.lowerBound(after, true);
    return (await db.getAllKeys(store, range, count)) as number[];
  }
  const tx = db.transaction(store);
  const keys: number[] = [];
  let cursor = await tx.store.openKeyCursor(after === undefined ? null : IDBKeyRange.upperBound(after, true), 'prev');
  while (cursor && keys.length < count) {
    keys.push(cursor.key as number);
    if (keys.length < count) cursor = await cursor.continue();
  }
  await tx.done;
  return keys;
}

/** Records by primary key, in the order of `ids` (undefined where missing). */
export async function getMany<T>(
  db: IDBPDatabase,
  store: Store,
  ids: readonly number[],
): Promise<Array<T | undefined>> {
  if (ids.length === 0) return [];
  const tx = db.transaction(store);
  const records = await Promise.all(ids.map((id) => tx.store.get(id) as Promise<T | undefined>));
  await tx.done;
  return records;
}

/** For each note id, the ids of its cards (cards.nid index), ascending. */
export async function cardIdsOfNotes(db: IDBPDatabase, nids: readonly number[]): Promise<number[][]> {
  if (nids.length === 0) return [];
  const tx = db.transaction('cards');
  const index = tx.store.index('nid');
  const keys = await Promise.all(nids.map((nid) => index.getAllKeys(nid) as Promise<number[]>));
  await tx.done;
  return keys;
}

/** For each note id, its card records (cards.nid index). */
export async function cardsOfNotes<T>(db: IDBPDatabase, nids: readonly number[]): Promise<T[][]> {
  if (nids.length === 0) return [];
  const tx = db.transaction('cards');
  const index = tx.store.index('nid');
  const cards = await Promise.all(nids.map((nid) => index.getAll(nid) as Promise<T[]>));
  await tx.done;
  return cards;
}

/** Card ids with a revlog entry at or after `sinceMs` (revlog ids are answer times in ms). */
export async function answeredSince(db: IDBPDatabase, sinceMs: number): Promise<Set<number>> {
  const cids = new Set<number>();
  let after: number | undefined;
  for (;;) {
    const range = after === undefined ? IDBKeyRange.lowerBound(sinceMs) : IDBKeyRange.lowerBound(after, true);
    const chunk = (await db.getAll('revlog', range, 5000)) as Array<{ id: number; cid: number }>;
    for (const entry of chunk) cids.add(entry.cid);
    if (chunk.length < 5000) return cids;
    after = chunk[chunk.length - 1]?.id;
  }
}

/** Number of records in a store. */
export function countAll(db: IDBPDatabase, store: Store): Promise<number> {
  return db.count(store);
}

/** The notes with ids in [first, last], ascending (one request). */
export async function notesInRange<T>(db: IDBPDatabase, first: number, last: number): Promise<T[]> {
  return (await db.getAll('notes', IDBKeyRange.bound(first, last))) as T[];
}

/** The cards of the notes with ids in [first, last] (cards.nid index, one request). */
export async function cardsOfNoteRange<T>(db: IDBPDatabase, first: number, last: number): Promise<T[]> {
  return (await db.getAllFromIndex('cards', 'nid', IDBKeyRange.bound(first, last))) as T[];
}
