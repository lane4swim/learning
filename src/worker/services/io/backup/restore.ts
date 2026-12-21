// Backup restore (FR-133, WF-02, BR-065, BR-066; API-018/019 kind 'backup'; plan IU-016).
// inspect: container, manifest and collection.json. run: validates the whole file first (sizes,
// SHA-256, schemas, references, counts), then writes it into a new database `recall-<timestamp>`
// in chunked commands (derived note fields, cleaned SVG files, daily aggregates), runs the
// integrity check, switches the pointer, makes the worker use the new database and deletes the
// old one. Any failure or cancel before the switch deletes the new database; the active one is
// never touched.
import type { IDBPDatabase } from 'idb';
import { streamingSha256 } from '../../../../domain/backup/sha256';
import {
  BackupProblem,
  readBackupDirectory,
  readCollection,
  scanBackup,
  scanTotal,
  type BackupCollection,
  type BackupDirectory,
  type BackupRecord,
  type ByteSource,
  type RecordStore,
  type References,
} from '../../../../domain/backup/validate';
import { isSvgName, mimeForName } from '../../../../domain/media/http';
import { cleanSvg, type RemovedKind } from '../../../../domain/media/svg';
import type { Card, CollectionConfig, DailyStats, Notetype, RevlogEntry } from '../../../../domain/model/types';
import { addStats, applyAnswer, createIntroducedTracker, revlogDay } from '../../../../domain/stats/aggregate';
import { RecallError, toRecallError } from '../../../../shared/errors';
import type { MethodContext, WorkerServices } from '../../../rpc/types';
import { writePointer } from '../../../store/pointer';
import { createReader, createRepo } from '../../../store/repo';
import { splitExtra } from '../../../store/repo/extra';
import { createRestoreTarget, deleteCollectionDatabase } from '../../../store/restore';
import { BULK_CHUNK, runCommand } from '../../../store/tx';
import { closeCollectionDb, deriveFields } from '../../collection';

export const VALIDATE_PHASE = 'restore.validate';
export const WRITE_PHASE = 'restore.write';

export interface RestoreEnv {
  now(): number;
  /** Minutes west of UTC at the given time. */
  timezoneOffset(nowMs: number): number;
}

const deviceEnv: RestoreEnv = {
  now: () => Date.now(),
  timezoneOffset: (nowMs) => new Date(nowMs).getTimezoneOffset(),
};

export interface RestoreWarning {
  code: 'svgCleaned' | 'svgRefused';
  name: string;
  removed?: RemovedKind[];
}

export interface InspectResult {
  kind: 'backup';
  manifest: {
    formatVersion: number;
    createdAt: string;
    app: { version: string; commit: string };
    collectionId: string;
    includesMedia: boolean;
  };
  counts: { notes: number; cards: number; revlog: number; media: number };
  warnings: RestoreWarning[];
}

export interface RestoreReport {
  kind: 'backup';
  /** The new active collection database. */
  database: string;
  counts: { notes: number; cards: number; revlog: number; media: number };
  warnings: RestoreWarning[];
}

export interface RestoreOptions {
  /** Test hook for TC-053, honoured only in `--mode e2e` builds: stop before or after the switch. */
  e2eHalt?: 'beforeSwitch' | 'afterSwitch';
}

/** Runs before a restore writes anything; IU-014 registers the automatic backup (FR-117). */
export type PreRestoreHook = (ctx: MethodContext) => Promise<void> | void;

const preRestoreHooks: PreRestoreHook[] = [];

export function registerPreRestoreHook(hook: PreRestoreHook): () => void {
  preRestoreHooks.push(hook);
  return () => {
    const index = preRestoreHooks.indexOf(hook);
    if (index >= 0) preRestoreHooks.splice(index, 1);
  };
}

// ---------------------------------------------------------------------------------------------

function blobSource(file: Blob): ByteSource {
  return {
    size: file.size,
    read: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
  };
}

/** BR-065 problems become IMPORT_CORRUPT / BACKUP_VERSION_UNSUPPORTED with their reason. */
function coded(error: unknown): RecallError {
  if (error instanceof BackupProblem) {
    return new RecallError(error.code, error.message, {
      reason: error.reason,
      ...(error.entry === undefined ? {} : { entry: error.entry }),
    });
  }
  return toRecallError(error);
}

async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw coded(error);
  }
}

async function checkQuota(ctx: MethodContext, directory: BackupDirectory): Promise<void> {
  // Test doubles of the services may have no storage service.
  const storage = ctx.services.storage as WorkerServices['storage'] | undefined;
  const status = await storage?.status();
  if (!status || status.quota === null) return;
  let required = 0;
  for (const entry of directory.entries.values()) required += entry.size;
  const available = status.quota - (status.usage ?? 0);
  if (required > available) {
    throw new RecallError('STORAGE_QUOTA', 'Not enough storage space for this backup', { required, available });
  }
}

async function open(file: Blob): Promise<{
  source: ByteSource;
  directory: BackupDirectory;
  collection: BackupCollection;
  refs: References;
}> {
  const source = blobSource(file);
  const directory = await readBackupDirectory(source);
  const { collection, refs } = await readCollection(source, directory, streamingSha256);
  return { source, directory, collection, refs };
}

/** API-018 import.inspect for a backup: BR-065 container checks and the contents (FR-133 step 3). */
export function inspectBackup(file: Blob): Promise<InspectResult> {
  return guarded(async () => {
    const { directory } = await open(file);
    const m = directory.manifest;
    return {
      kind: 'backup',
      manifest: {
        formatVersion: m.formatVersion,
        createdAt: m.createdAt,
        app: m.app,
        collectionId: m.collectionId,
        includesMedia: m.includesMedia,
      },
      counts: { ...m.counts },
      warnings: [],
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Writing into the target database

async function sha1Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

function cleanedMedia(
  name: string,
  input: Uint8Array,
): { bytes: Uint8Array<ArrayBuffer>; warning?: RestoreWarning } | null {
  if (!isSvgName(name)) return { bytes: Uint8Array.from(input) };
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(input);
  } catch {
    return null;
  }
  const result = cleanSvg(text);
  if (!result.ok) return null;
  if (result.removed.length === 0 && result.svg === text) return { bytes: Uint8Array.from(input) };
  return {
    bytes: new TextEncoder().encode(result.svg),
    warning: { code: 'svgCleaned', name, removed: result.removed },
  };
}

interface Writer {
  records(store: RecordStore, records: BackupRecord[]): Promise<void>;
  media(name: string, bytes: Uint8Array): Promise<void>;
  warnings: RestoreWarning[];
  mediaStored: number;
}

function createWriter(
  ctx: MethodContext,
  db: IDBPDatabase,
  collection: BackupCollection,
  env: RestoreEnv,
  nowMs: number,
): Writer {
  const lock = ctx.services.lock;
  const notetypes = new Map(collection.notetypes.map((n) => [n.id as number, n as unknown as Notetype] as const));
  const config = collection.config as unknown as CollectionConfig;
  const offset = env.timezoneOffset(nowMs);
  const isIntroduced = createIntroducedTracker();
  const warnings: RestoreWarning[] = [];
  // Home deck of every card written, for the daily aggregates of the review log: the file has the
  // cards before the review log (§8.5), so the revlog chunks need not read cards back (#64).
  const homeDeck = new Map<number, number>();

  // Each command issues a chunk's requests together and awaits them as one batch (§8.4.3 rule 4):
  // awaiting them one by one left the worker idle for a round trip per record (#64).
  async function writeRevlog(chunk: RevlogEntry[]): Promise<void> {
    await runCommand(db, ['revlog', 'dailyStats'], lock, async (tx) => {
      const repo = createRepo(tx);
      const written = Promise.all(chunk.map((entry) => repo.put('revlog', entry)));
      // Daily aggregates (BR-071) as stats.rebuild computes them (IU-035), chunk by chunk.
      const partial = new Map<string, DailyStats>();
      for (const entry of chunk) {
        const introduced = isIntroduced(entry);
        const did = homeDeck.get(entry.cid);
        if (did === undefined) continue;
        const day = revlogDay(entry.id, config, offset);
        const key = `${String(day)}/${String(did)}`;
        partial.set(key, applyAnswer(partial.get(key), { day, did, entry, introduced }));
      }
      const records = [...partial.values()];
      const existing = await Promise.all(records.map((record) => repo.get('dailyStats', [record.day, record.did])));
      await Promise.all(records.map((record, i) => repo.put('dailyStats', addStats(existing[i], record))));
      await written;
    });
  }

  const writer: Writer = {
    warnings,
    mediaStored: 0,
    async records(store, records) {
      if (store === 'notes') {
        // Derived fields before the transaction (§8.4.3 rule 2).
        const notes = await Promise.all(
          records.map(async (raw) => {
            const note = splitExtra('notes', raw);
            const type = notetypes.get(note.mid);
            return { ...note, ...(await deriveFields(note.fields, { sortf: type?.sortf ?? 0 })) };
          }),
        );
        await runCommand(db, ['notes'], lock, async (tx) => {
          const repo = createRepo(tx);
          await Promise.all(notes.map((note) => repo.put('notes', note)));
        });
      } else if (store === 'cards') {
        await runCommand(db, ['cards'], lock, async (tx) => {
          const repo = createRepo(tx);
          await Promise.all(
            records.map((raw) => {
              const card: Card = splitExtra('cards', raw);
              homeDeck.set(card.id, card.odid !== 0 ? card.odid : card.did);
              return repo.put('cards', card);
            }),
          );
        });
      } else {
        await writeRevlog(records.map((raw) => splitExtra('revlog', raw)));
      }
    },
    async media(name, input) {
      const cleaned = cleanedMedia(name, input);
      if (!cleaned) {
        warnings.push({ code: 'svgRefused', name });
        return;
      }
      if (cleaned.warning) warnings.push(cleaned.warning);
      const sha1 = await sha1Hex(cleaned.bytes);
      await runCommand(db, ['media'], lock, async (tx) => {
        await createRepo(tx).put('media', {
          name,
          blob: new Blob([cleaned.bytes], { type: mimeForName(name) }),
          sha1,
          size: cleaned.bytes.length,
          mtime: Math.floor(nowMs / 1000),
        });
      });
      writer.mediaStored += 1;
    },
  };
  return writer;
}

async function writeCollection(
  ctx: MethodContext,
  db: IDBPDatabase,
  directory: BackupDirectory,
  collection: BackupCollection,
): Promise<void> {
  await runCommand(db, ['meta', 'decks', 'presets', 'notetypes'], ctx.services.lock, async (tx) => {
    const repo = createRepo(tx);
    await Promise.all([
      repo.put('meta', { key: 'config', value: collection.config as unknown as CollectionConfig }),
      repo.put('meta', { key: 'settings', value: collection.settings }),
      repo.put('meta', { key: 'collectionId', value: directory.manifest.collectionId }),
      ...collection.decks.map((deck) => repo.put('decks', splitExtra('decks', deck))),
      ...collection.presets.map((preset) => repo.put('presets', splitExtra('presets', preset))),
      ...collection.notetypes.map((notetype) => repo.put('notetypes', splitExtra('notetypes', notetype))),
    ]);
  });
}

/** Integrity check of the new database (FR-009 subset): record counts and the configuration. */
async function checkIntegrity(db: IDBPDatabase, directory: BackupDirectory, mediaStored: number): Promise<void> {
  const reader = createReader(db);
  const { counts } = directory.manifest;
  const actual = {
    notes: await reader.count('notes'),
    cards: await reader.count('cards'),
    revlog: await reader.count('revlog'),
    media: await reader.count('media'),
  };
  const expected = { notes: counts.notes, cards: counts.cards, revlog: counts.revlog, media: mediaStored };
  const config = await reader.get('meta', 'config');
  if (JSON.stringify(actual) !== JSON.stringify(expected) || !config) {
    throw new RecallError('INTERNAL', 'The restored collection failed the integrity check', { expected, actual });
  }
}

async function e2eHalt(options: RestoreOptions, point: NonNullable<RestoreOptions['e2eHalt']>): Promise<void> {
  if (import.meta.env.MODE !== 'e2e' || options.e2eHalt !== point) return;
  const channel = new BroadcastChannel('recall-e2e');
  channel.postMessage({ restoreHalted: point });
  channel.close();
  await new Promise<never>(() => undefined);
}

/** API-019 import.run for a backup (FR-133, WF-02). */
export async function restoreBackup(
  ctx: MethodContext,
  file: Blob,
  options: RestoreOptions = {},
  env: RestoreEnv = deviceEnv,
): Promise<RestoreReport> {
  ctx.services.lock.assertWriter();
  const { source, directory, collection, refs } = await guarded(() => open(file));
  await checkQuota(ctx, directory);
  const total = scanTotal(directory.manifest);
  ctx.throwIfCancelled();

  // 1. Validate everything before writing (BR-065).
  await guarded(() =>
    scanBackup(
      source,
      directory,
      refs,
      { hasher: streamingSha256, chunkSize: BULK_CHUNK },
      {
        checkpoint: (done) => {
          ctx.progress({ phase: VALIDATE_PHASE, done, total });
          ctx.throwIfCancelled();
        },
      },
    ),
  );
  for (const hook of preRestoreHooks) await hook(ctx);
  ctx.throwIfCancelled();

  // 2. Write into the new database (BR-066); delete it on any failure or cancel.
  const nowMs = env.now();
  const previous = ctx.services.activeDatabase;
  const target = await createRestoreTarget(nowMs, previous);
  let writer: Writer;
  try {
    await writeCollection(ctx, target.db, directory, collection);
    ctx.throwIfCancelled();
    writer = createWriter(ctx, target.db, collection, env, nowMs);
    const fresh: References = { ...refs, notes: new Set(), cards: new Set(), revlog: new Set() };
    // The validation pass verified every checksum; this pass checks the records again but does not
    // hash the file a second time (#64). A File is a snapshot: a changed file fails to read.
    await guarded(() =>
      scanBackup(
        source,
        directory,
        fresh,
        { hasher: null, chunkSize: BULK_CHUNK },
        {
          records: (store, records) => writer.records(store, records),
          media: (name, bytes) => writer.media(name, bytes),
          checkpoint: (done) => {
            ctx.progress({ phase: WRITE_PHASE, done, total });
            ctx.throwIfCancelled();
          },
        },
      ),
    );
    await checkIntegrity(target.db, directory, writer.mediaStored);
    ctx.throwIfCancelled();
    await e2eHalt(options, 'beforeSwitch');
    await writePointer(target.name, env.now());
  } catch (error) {
    await deleteCollectionDatabase(target.name, target.db);
    throw coded(error);
  }

  // 3. The switch is done: use the new database, drop the old one.
  target.db.close();
  ctx.services.activeDatabase = target.name;
  closeCollectionDb();
  await e2eHalt(options, 'afterSwitch');
  if (previous && previous !== target.name) await deleteCollectionDatabase(previous);

  const { notes, cards, revlog } = directory.manifest.counts;
  return {
    kind: 'backup',
    database: target.name,
    counts: { notes, cards, revlog, media: writer.mediaStored },
    warnings: writer.warnings,
  };
}
