// Collection service (FR-002, API-001): the shared connection to the active collection
// database, collection.open, and the note-write helpers used by later services.
import type { IDBPDatabase } from 'idb';
import { deriveNoteFields, newGuid, type DerivedNoteFields } from '../../domain/model/derive';
import { STOCK_NOTETYPE_COUNT, stockCollection } from '../../domain/model/stock';
import type { Notetype } from '../../domain/model/types';
import { RecallError } from '../../shared/errors';
import type { WorkerServices } from '../rpc/types';
import { prepareCollection } from '../store/migrations';
import { createRepo } from '../store/repo';
import { runCommand } from '../store/tx';

interface CachedConnection {
  name: string;
  db: Promise<IDBPDatabase>;
}

let cached: CachedConnection | null = null;

function forget(entry: CachedConnection): void {
  if (cached === entry) cached = null;
}

/**
 * The connection to the active collection database (`services.activeDatabase`), opened once and
 * shared by all services. It is dropped when it closes (db.ts closes it when another tab
 * upgrades or deletes the database) or when the active database changes (restore), and reopened
 * on the next call.
 */
export function collectionDb(services: Pick<WorkerServices, 'activeDatabase'>): Promise<IDBPDatabase> {
  const name = services.activeDatabase;
  if (name === null) {
    return Promise.reject(new RecallError('INTERNAL', 'No active collection database (startup failed)'));
  }
  if (cached?.name === name) return cached.db;
  closeCollectionDb();
  const entry: CachedConnection = { name, db: prepareCollection(name) };
  cached = entry;
  entry.db.then(
    (db) => {
      db.addEventListener('versionchange', () => {
        forget(entry);
      });
      db.addEventListener('close', () => {
        forget(entry);
      });
    },
    () => {
      forget(entry);
    },
  );
  return entry.db;
}

/** Closes and forgets the shared connection (tests; before a restore switches databases). */
export function closeCollectionDb(): void {
  const entry = cached;
  cached = null;
  entry?.db.then(
    (db) => {
      db.close();
    },
    () => undefined,
  );
}

export interface CollectionStats {
  decks: number;
  notetypes: number;
  notes: number;
  cards: number;
}

export interface OpenResult {
  created: boolean;
  stats: CollectionStats;
}

/** Device inputs of collection.open; tests replace them. */
export interface CollectionEnv {
  now(): number;
  /** Minutes west of UTC at the given time. */
  timezoneOffset(nowMs: number): number;
  randomUUID(): string;
}

export const deviceEnv: CollectionEnv = {
  now: () => Date.now(),
  timezoneOffset: (nowMs) => new Date(nowMs).getTimezoneOffset(),
  randomUUID: () => crypto.randomUUID(),
};

const CREATE_STORES = ['meta', 'decks', 'presets', 'notetypes'];

/**
 * API-001: opens the collection and creates the stock content (FR-002) in one command if no
 * config exists yet. A read-only instance cannot create it (DB_LOCKED_ELSEWHERE).
 */
export async function openCollection(services: WorkerServices, env: CollectionEnv = deviceEnv): Promise<OpenResult> {
  const db = await collectionDb(services);
  let created = false;
  if ((await db.get('meta', 'config')) === undefined) {
    const nowMs = env.now();
    const timezoneOffset = env.timezoneOffset(nowMs);
    const collectionId = env.randomUUID();
    created = await runCommand(db, CREATE_STORES, services.lock, async (tx) => {
      const repo = createRepo(tx);
      // Checked again inside the command, so an existing collection is never overwritten.
      if ((await repo.get('meta', 'config')) !== undefined) return false;
      const notetypeIds = await repo.nextIds('notetypes', nowMs, STOCK_NOTETYPE_COUNT);
      const stock = stockCollection({ nowMs, timezoneOffset, notetypeIds });
      await repo.put('meta', { key: 'config', value: stock.config });
      await repo.put('meta', { key: 'settings', value: stock.settings });
      await repo.put('meta', { key: 'collectionId', value: collectionId });
      for (const deck of stock.decks) await repo.put('decks', deck);
      for (const preset of stock.presets) await repo.put('presets', preset);
      for (const notetype of stock.notetypes) await repo.put('notetypes', notetype);
      return true;
    });
  }
  const [decks, notetypes, notes, cards] = await Promise.all([
    db.count('decks'),
    db.count('notetypes'),
    db.count('notes'),
    db.count('cards'),
  ]);
  return { created, stats: { decks, notetypes, notes, cards } };
}

async function webCryptoSha1(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)));
}

/**
 * The derived fields of a note (sfld, csum, searchText; BR-052, BR-061, BR-070). Hashing is
 * async, so call this before the command transaction opens (§8.4.3 rule 2).
 */
export function deriveFields(fields: readonly string[], notetype: Pick<Notetype, 'sortf'>): Promise<DerivedNoteFields> {
  return deriveNoteFields(fields, notetype.sortf, webCryptoSha1);
}

/** A guid for a new note (BR-060). */
export function newNoteGuid(): string {
  return newGuid((bytes) => {
    crypto.getRandomValues(bytes);
  });
}
