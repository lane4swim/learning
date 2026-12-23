// Automatic backups (FR-117, FR-118, WF-05, §8.9): triggers, retention and status. Backups go to
// the `recall-backups` database (src/worker/store/backups.ts) in the §8.5 format, written by the
// IU-012 writer. Triggers: 30 minutes of activity (counted by an after-call hook of the
// dispatcher), before a restore (pre-restore hook of IU-016), before destructive bulk actions
// (backupBeforeDestructive, called by those commands) and before a schema upgrade (pre-upgrade
// hook). A failing automatic backup never fails what triggered it: it is logged and recorded in
// the status (TC-184). Importing this module registers the hooks (src/worker/rpc/methods/backup.ts
// imports it, and method files load before startup opens the collection).
import type { IDBPDatabase } from 'idb';
import { version } from '../../../package.json';
import { backupFileName } from '../../domain/backup/format';
import type { BackupStore } from '../../domain/backup/records';
import { mediaDue, reminderDue, retain } from '../../domain/backup/retention';
import { streamingSha256 } from '../../domain/backup/sha256';
import { writeBackup, type BackupMediaFile, type BackupSource } from '../../domain/backup/write';
import type { CollectionConfig, CollectionStores, Settings } from '../../domain/model/types';
import { RecallError, toRecallError } from '../../shared/errors';
import { registerAfterCallHook } from '../rpc/dispatcher';
import type { MethodContext } from '../rpc/types';
import {
  backupsStore,
  openAsIs,
  type BackupKind,
  type BackupMeta,
  type BackupState,
  type BackupsStore,
  type StoredBackup,
} from '../store/backups';
import { registerPreUpgradeHook, type PreUpgradeInfo } from '../store/migrations';
import { createReader, type Reader } from '../store/repo';
import { BULK_CHUNK } from '../store/tx';
import { exportBackup } from './io/backup/writer';
import { registerPreRestoreHook } from './io/backup/restore';

/** Calls further apart than this are idle time, not activity. */
export const ACTIVITY_GAP_MS = 5 * 60_000;
/** FR-117: at most one automatic backup per 30 minutes of activity. */
export const ACTIVITY_INTERVAL_MS = 30 * 60_000;
/** Calls that are not user activity. */
const NOT_ACTIVITY = ['backup.', 'e2e.'];

export interface AutoBackupEnv {
  now(): number;
  /** Minutes west of UTC at the given time. */
  timezoneOffset(nowMs: number): number;
  log(message: string, error: unknown): void;
  store: BackupsStore;
}

const deviceEnv: AutoBackupEnv = {
  now: () => Date.now(),
  timezoneOffset: (nowMs) => new Date(nowMs).getTimezoneOffset(),
  log: (message, error) => {
    console.warn(message, error);
  },
  store: backupsStore,
};

let env: AutoBackupEnv = deviceEnv;
let lastCall: number | null = null;
let active = 0;

/** Tests: replaces the clock, the logger or the store; returns a function that restores the previous env. */
export function setAutoBackupEnv(partial: Partial<AutoBackupEnv>): () => void {
  const previous = env;
  env = { ...deviceEnv, ...partial };
  return () => {
    env = previous;
  };
}

/** Tests: forgets the activity counted so far. */
export function resetAutoBackup(): void {
  lastCall = null;
  active = 0;
}

export interface BackupStatus {
  lastBackup: BackupMeta | null;
  lastError: BackupState['lastError'];
  lastSaved: number | null;
  reminderDue: boolean;
}

async function readState(now: number): Promise<{ state: BackupState; stored: boolean }> {
  const stored = await env.store.readState();
  return stored
    ? { state: stored, stored: true }
    : { state: { since: now, lastSaved: null, lastError: null }, stored: false };
}

async function updateState(change: (state: BackupState) => BackupState): Promise<void> {
  const { state } = await readState(env.now());
  await env.store.writeState(change(state));
}

/** A context for a backup run inside another command: no progress, and not cancelled by it. */
function quiet(ctx: MethodContext): MethodContext {
  return { ...ctx, progress: () => undefined, throwIfCancelled: () => undefined };
}

async function uniqueName(fileName: string): Promise<string> {
  if (!(await env.store.has(fileName))) return fileName;
  for (let n = 2; ; n += 1) {
    const candidate = fileName.replace(/(\.rekal|\.recall)$/, `-${String(n)}$1`);
    if (!(await env.store.has(candidate))) return candidate;
  }
}

async function lastWithMedia(): Promise<number | null> {
  const withMedia = (await env.store.list()).filter((backup) => backup.includesMedia);
  return withMedia[0]?.created ?? null;
}

/** Stores a written backup, applies retention and clears an earlier failure. */
async function keep(blob: Blob, kind: BackupKind, includesMedia: boolean, created: number): Promise<BackupMeta> {
  const file = await uniqueName(backupFileName(created, env.timezoneOffset(created)));
  const meta: BackupMeta = { file, created, kind, size: blob.size, includesMedia };
  await env.store.put({ ...meta, blob });
  const { drop } = retain(await env.store.list(), created, env.timezoneOffset(created));
  await env.store.delete(drop);
  await updateState((state) => ({ ...state, lastError: null }));
  return meta;
}

async function recordFailure(kind: BackupKind, error: unknown): Promise<void> {
  const coded = toRecallError(error);
  env.log(`Automatic backup (${kind}) failed`, coded);
  try {
    await updateState((state) => ({ ...state, lastError: { code: coded.code, kind, at: env.now() } }));
  } catch (stateError) {
    env.log('The backup status could not be stored', stateError);
  }
}

/**
 * Writes a backup of the active collection into recall-backups. Without `includeMedia`, media are
 * included only if no backup with media is less than a week old (FR-117). Throws on failure.
 */
export async function createBackup(ctx: MethodContext, kind: BackupKind, includeMedia?: boolean): Promise<BackupMeta> {
  ctx.services.lock.assertWriter();
  const created = env.now();
  const media = includeMedia ?? mediaDue(await lastWithMedia(), created);
  const { blob } = await exportBackup(
    quiet(ctx),
    { includeMedia: media },
    { now: () => created, timezoneOffset: (ms) => env.timezoneOffset(ms) },
  );
  return keep(blob, kind, media, created);
}

/** An automatic backup: failures are logged and recorded in the status, never thrown (WF-05). */
export async function safeBackup(ctx: MethodContext, kind: BackupKind): Promise<BackupMeta | null> {
  try {
    return await createBackup(ctx, kind);
  } catch (error) {
    await recordFailure(kind, error);
    return null;
  }
}

/** FR-117: commands that delete or rewrite many records call this before their transaction. */
export async function backupBeforeDestructive(ctx: MethodContext): Promise<void> {
  if (ctx.services.lock.state !== 'writer') return;
  await safeBackup(ctx, 'pre-bulk');
}

/** After-call hook: counts activity and backs up after ACTIVITY_INTERVAL_MS of it. */
export async function noteActivity(method: string, ctx: MethodContext): Promise<void> {
  if (NOT_ACTIVITY.some((prefix) => method.startsWith(prefix))) return;
  if (ctx.services.lock.state !== 'writer' || ctx.services.activeDatabase === null) return;
  const now = env.now();
  if (lastCall !== null && now >= lastCall && now - lastCall <= ACTIVITY_GAP_MS) active += now - lastCall;
  lastCall = now;
  if (active < ACTIVITY_INTERVAL_MS) return;
  active = 0;
  await safeBackup(ctx, 'auto');
}

// --- Pre-upgrade backup (§8.9): the database is read at its old version, before the migration. ---

const MEDIA_CHUNK = 50;
const MEDIA_SLICE = 1024 * 1024;

type KeyOf<S extends BackupStore | 'media'> = S extends 'media' ? string : number;

async function* chunks<S extends BackupStore | 'media'>(
  reader: Reader,
  store: S,
  size: number,
): AsyncIterable<ReadonlyArray<CollectionStores[S]>> {
  let after: KeyOf<S> | null = null;
  for (;;) {
    const range: IDBKeyRange | null = after === null ? null : IDBKeyRange.lowerBound(after, true);
    const batch = await reader.getAll(store, range, size);
    if (batch.length === 0) return;
    yield batch;
    if (batch.length < size) return;
    const last = batch.at(-1) as { id?: number; name?: string } | undefined;
    after = (store === 'media' ? last?.name : last?.id) as KeyOf<S>;
  }
}

async function* slices(blob: Blob): AsyncIterable<Uint8Array> {
  for (let offset = 0; offset < blob.size; offset += MEDIA_SLICE) {
    yield new Uint8Array(await blob.slice(offset, offset + MEDIA_SLICE).arrayBuffer());
  }
}

/** The records of a database opened as it is; mirrors the export source of the IU-012 writer. */
function sourceOf(db: IDBPDatabase): BackupSource {
  const reader = createReader(db);
  return {
    async meta() {
      const [config, settings, collectionId] = await Promise.all([
        reader.get('meta', 'config'),
        reader.get('meta', 'settings'),
        reader.get('meta', 'collectionId'),
      ]);
      if (!config || typeof collectionId?.value !== 'string') {
        throw new RecallError('INTERNAL', 'The collection is not initialised');
      }
      return {
        config: config.value as CollectionConfig,
        settings: (settings?.value ?? {}) as Settings,
        collectionId: collectionId.value,
      };
    },
    records: (store) => chunks(reader, store, BULK_CHUNK),
    async *media() {
      for await (const batch of chunks(reader, 'media', MEDIA_CHUNK)) {
        yield batch.map((file): BackupMediaFile => ({ name: file.name, read: () => slices(file.blob) }));
      }
    },
  };
}

/** Pre-upgrade hook (§8.9): backs up `info.name` at its current version. Never stops the upgrade. */
export async function preUpgradeBackup(info: PreUpgradeInfo): Promise<void> {
  try {
    const created = env.now();
    const media = mediaDue(await lastWithMedia(), created);
    const db = await openAsIs(info.name);
    const parts: Uint8Array[] = [];
    try {
      await writeBackup(
        sourceOf(db),
        { includeMedia: media, nowMs: created, app: { version, commit: 'unknown' } },
        { createHasher: streamingSha256, write: (chunk) => parts.push(chunk) },
      );
    } finally {
      db.close();
    }
    await keep(new Blob(parts as BlobPart[], { type: 'application/zip' }), 'pre-upgrade', media, created);
  } catch (error) {
    await recordFailure('pre-upgrade', error);
  }
}

// --- Status and the backup-file reminder (FR-118) ---

export async function backupStatus(ctx: MethodContext): Promise<BackupStatus> {
  const now = env.now();
  const { state, stored } = await readState(now);
  if (!stored && ctx.services.lock.state === 'writer') await env.store.writeState(state);
  const [lastBackup] = await env.store.list();
  return {
    lastBackup: lastBackup ?? null,
    lastError: state.lastError,
    lastSaved: state.lastSaved,
    reminderDue: reminderDue(state, now),
  };
}

/** The user saved a backup file (exported and delivered, or downloaded from recall-backups). */
export async function markSaved(ctx: MethodContext): Promise<BackupStatus> {
  const now = env.now();
  await updateState((state) => ({ ...state, lastSaved: now }));
  return backupStatus(ctx);
}

export async function storedBackup(file: string): Promise<StoredBackup> {
  const record = await env.store.get(file);
  if (!record) throw new RecallError('NOT_FOUND', `No stored backup ${file}`);
  return record;
}

export function listBackups(): Promise<BackupMeta[]> {
  return env.store.list();
}

registerAfterCallHook(noteActivity);
registerPreRestoreHook((ctx) => safeBackup(ctx, 'pre-restore').then(() => undefined));
registerPreUpgradeHook(preUpgradeBackup);
