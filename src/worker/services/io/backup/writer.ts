// Backup export (FR-132, API-020 kind 'backup', §8.5): reads the active collection in chunks of
// BULK_CHUNK records by key range (never a full getAll, NFR-PERF-006) through the Reader, and
// streams them into the ZIP with the domain writer. Each chunk is its own read-only request;
// hashing and compression happen outside IndexedDB requests. Progress and cancel between chunks.
import { version } from '../../../../../package.json';
import { backupFileName } from '../../../../domain/backup/format';
import type { BackupStore } from '../../../../domain/backup/records';
import { streamingSha256 } from '../../../../domain/backup/sha256';
import { writeBackup, type BackupMediaFile, type BackupSource } from '../../../../domain/backup/write';
import type { CollectionConfig, CollectionStores, Settings } from '../../../../domain/model/types';
import { RecallError } from '../../../../shared/errors';
import type { MethodContext } from '../../../rpc/types';
import { createReader, type Reader } from '../../../store/repo';
import { BULK_CHUNK } from '../../../store/tx';
import { collectionDb } from '../../collection';

/** Media records carry blobs; fewer per read keeps memory low. */
const MEDIA_CHUNK = 50;
/** Media are passed to the ZIP in slices of this many bytes. */
const MEDIA_SLICE = 1024 * 1024;

export interface BackupOptions {
  includeMedia: boolean;
  /** App version and build commit for the manifest; the page knows the commit (FR-127). */
  app?: { version: string; commit: string };
}

export interface BackupResult {
  blob: Blob;
  fileName: string;
}

export interface BackupEnv {
  now(): number;
  /** Minutes west of UTC at the given time. */
  timezoneOffset(nowMs: number): number;
}

const deviceEnv: BackupEnv = {
  now: () => Date.now(),
  timezoneOffset: (nowMs) => new Date(nowMs).getTimezoneOffset(),
};

type KeyOf<S extends BackupStore | 'media'> = S extends 'media' ? string : number;

function keyOf(store: BackupStore | 'media', record: unknown): IDBValidKey {
  const r = record as { id?: number; name?: string };
  return (store === 'media' ? r.name : r.id) ?? 0;
}

/** Reads `store` in key order, `size` records per request, continuing after the last key. */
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
    after = keyOf(store, batch.at(-1)) as KeyOf<S>;
  }
}

async function* slices(blob: Blob): AsyncIterable<Uint8Array> {
  for (let offset = 0; offset < blob.size; offset += MEDIA_SLICE) {
    yield new Uint8Array(await blob.slice(offset, offset + MEDIA_SLICE).arrayBuffer());
  }
}

function idbSource(reader: Reader): BackupSource {
  return {
    async meta() {
      const [config, settings, collectionId] = await Promise.all([
        reader.get('meta', 'config'),
        reader.get('meta', 'settings'),
        reader.get('meta', 'collectionId'),
      ]);
      if (!config || typeof collectionId?.value !== 'string') {
        throw new RecallError('INTERNAL', 'The collection is not initialised (collection.open)');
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

/** API-020 export.run kind 'backup'. `readerFor` lets tests observe the reads (TC-179). */
export async function exportBackup(
  ctx: MethodContext,
  options: BackupOptions,
  env: BackupEnv = deviceEnv,
  readerFor: (db: Parameters<typeof createReader>[0]) => Reader = createReader,
): Promise<BackupResult> {
  const db = await collectionDb(ctx.services);
  const reader = readerFor(db);
  const nowMs = env.now();
  const [notes, cards, revlog, media] = await Promise.all([
    reader.count('notes'),
    reader.count('cards'),
    reader.count('revlog'),
    options.includeMedia ? reader.count('media') : Promise.resolve(0),
  ]);
  const total = notes + cards + revlog + media;
  const parts: Uint8Array[] = [];
  // Progress counts records, then media files, across all entries.
  const base: Record<string, number> = { 'notes.jsonl': 0, 'cards.jsonl': notes, 'revlog.jsonl': notes + cards };
  const mediaBase = notes + cards + revlog;

  await writeBackup(
    idbSource(reader),
    { includeMedia: options.includeMedia, nowMs, app: options.app ?? { version, commit: 'unknown' } },
    {
      createHasher: streamingSha256,
      write: (chunk) => parts.push(chunk),
      checkpoint: ({ entry, done }) => {
        ctx.progress({ phase: 'backup.write', done: (base[entry] ?? mediaBase) + done, total });
        ctx.throwIfCancelled();
      },
    },
  );
  return {
    blob: new Blob(parts as BlobPart[], { type: 'application/zip' }),
    fileName: backupFileName(nowMs, env.timezoneOffset(nowMs)),
  };
}
