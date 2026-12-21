// Migration runner (§8.9, FR-114): pre-upgrade hooks → store/index changes in onupgradeneeded →
// data rewrites in chunks with progress, resumable after an interruption.
import type { IDBPDatabase, IDBPTransaction } from 'idb';
import type { Progress } from '../../../shared/rpc';
import { openDatabase, type DatabaseSchema } from '../db';
import { BULK_CHUNK, noteWrite } from '../tx';

export type UpgradeTransaction = IDBPTransaction<unknown, string[], 'versionchange'>;

/** Rewrites every record of one store; return undefined to leave a record unchanged. */
export interface DataRewrite {
  store: string;
  map(record: unknown): unknown;
}

/** One schema version. Forward-only: there is no down migration. */
export interface Migration {
  version: number;
  /** Store and index changes; runs inside onupgradeneeded. Must not await anything. */
  upgrade(db: IDBPDatabase, tx: UpgradeTransaction): void;
  /** Data rewrites; run after the upgrade, in chunks, before the UI starts. */
  rewrites?: DataRewrite[];
}

export interface PreUpgradeInfo {
  name: string;
  fromVersion: number;
  toVersion: number;
}

/** Runs while the database is still at `fromVersion` (e.g. the automatic backup of IU-014). Rejecting stops the upgrade. */
export type PreUpgradeHook = (info: PreUpgradeInfo) => Promise<void>;

export interface PrepareOptions {
  migrations: readonly Migration[];
  hooks?: readonly PreUpgradeHook[];
  onProgress?: (progress: Progress) => void;
  chunkSize?: number;
}

/** Key of the resume marker in the `meta` store: pending rewrite steps, updated in each chunk's transaction. */
export const MIGRATION_KEY = 'migration';

interface PendingStep {
  version: number;
  step: number;
  /** Last key already rewritten; null before the first chunk. */
  after: IDBValidKey | null;
}

interface MigrationMarker {
  key: typeof MIGRATION_KEY;
  value: PendingStep[];
}

function sorted(migrations: readonly Migration[]): Migration[] {
  const list = [...migrations].sort((a, b) => a.version - b.version);
  list.forEach((m, i) => {
    if (m.version !== i + 1)
      throw new Error(`Migrations must be numbered 1…n without gaps (found v${String(m.version)})`);
  });
  return list;
}

/** The IndexedDB schema for a migration list: version = newest migration; upgrade runs every newer step. */
export function buildSchema(migrations: readonly Migration[]): DatabaseSchema {
  const list = sorted(migrations);
  const version = list.length;
  return {
    version,
    upgrade(db, oldVersion, tx) {
      const steps: PendingStep[] = [];
      for (const migration of list) {
        if (migration.version <= oldVersion) continue;
        migration.upgrade(db, tx);
        // A new database has no records, so only an existing one needs its data rewritten.
        if (oldVersion > 0) {
          (migration.rewrites ?? []).forEach((_, step) =>
            steps.push({ version: migration.version, step, after: null }),
          );
        }
      }
      if (steps.length > 0) {
        const marker: MigrationMarker = { key: MIGRATION_KEY, value: steps };
        tx.objectStore('meta')
          .put(marker)
          .catch(() => undefined);
      }
    },
  };
}

async function versionOnDisk(name: string): Promise<number | undefined> {
  if (typeof indexedDB.databases !== 'function') return undefined;
  return (await indexedDB.databases()).find((d) => d.name === name)?.version;
}

async function pendingSteps(db: IDBPDatabase): Promise<PendingStep[]> {
  if (!db.objectStoreNames.contains('meta')) return [];
  const marker = (await db.get('meta', MIGRATION_KEY)) as MigrationMarker | undefined;
  return marker?.value ?? [];
}

async function runRewrites(
  db: IDBPDatabase,
  list: Migration[],
  chunkSize: number,
  onProgress: ((progress: Progress) => void) | undefined,
): Promise<void> {
  let pending = await pendingSteps(db);
  if (pending.length === 0) return;

  const rewriteOf = (p: PendingStep): DataRewrite => {
    const rewrite = list[p.version - 1]?.rewrites?.[p.step];
    if (!rewrite) throw new Error(`Unknown pending migration step v${String(p.version)}#${String(p.step)}`);
    return rewrite;
  };
  let total = 0;
  for (const p of pending) total += await db.count(rewriteOf(p).store);
  let done = 0;

  while (pending.length > 0) {
    const [current, ...rest] = pending as [PendingStep, ...PendingStep[]];
    const rewrite = rewriteOf(current);
    // One readwrite transaction per chunk; only IndexedDB requests are awaited inside (§8.4.3).
    const tx = db.transaction([rewrite.store, 'meta'], 'readwrite', { durability: 'strict' });
    noteWrite();
    const store = tx.objectStore(rewrite.store);
    const range = current.after === null ? null : IDBKeyRange.lowerBound(current.after, true);
    const [keys, records] = await Promise.all([store.getAllKeys(range, chunkSize), store.getAll(range, chunkSize)]);
    let mapped: unknown[];
    try {
      // Map the whole chunk before writing, so a failing map leaves no request pending.
      mapped = records.map((record) => rewrite.map(record));
    } catch (error) {
      tx.abort();
      await tx.done.catch(() => undefined);
      throw error;
    }
    for (const record of mapped) {
      // A failed write aborts the transaction; the error surfaces through tx.done.
      if (record !== undefined) store.put(record).catch(() => undefined);
    }
    const lastKey = keys.at(-1);
    pending = keys.length < chunkSize || lastKey === undefined ? rest : [{ ...current, after: lastKey }, ...rest];
    const meta = tx.objectStore('meta');
    (pending.length > 0
      ? meta.put({ key: MIGRATION_KEY, value: pending } satisfies MigrationMarker)
      : meta.delete(MIGRATION_KEY)
    ).catch(() => undefined);
    await tx.done;
    done += records.length;
    if (records.length > 0) onProgress?.({ phase: 'migrate', done, total });
  }
}

/**
 * Opens `name` at the newest migration's version (§8.9):
 * 1. if an existing database is older, every pre-upgrade hook runs first (database still at the old version);
 * 2. the version change runs the store/index steps and records pending data rewrites;
 * 3. pending rewrites run in chunks (≤ BULK_CHUNK records per transaction) with progress. An
 *    interrupted rewrite resumes from the last committed chunk on the next start.
 * A database newer than the app fails with DB_VERSION_NEWER and is not changed.
 */
export async function prepareDatabase(name: string, options: PrepareOptions): Promise<IDBPDatabase> {
  const list = sorted(options.migrations);
  const schema = buildSchema(list);
  const current = await versionOnDisk(name);
  if (current !== undefined && current > 0 && current < schema.version) {
    for (const hook of options.hooks ?? []) {
      await hook({ name, fromVersion: current, toVersion: schema.version });
    }
  }
  const db = await openDatabase(name, schema);
  try {
    await runRewrites(db, list, options.chunkSize ?? BULK_CHUNK, options.onProgress);
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}
