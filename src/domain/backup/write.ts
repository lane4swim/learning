// Backup writer (FR-132, §8.5, NFR-PERF-006): streams collection.json, the JSON Lines entries and
// the media files into a ZIP and writes manifest.json last with counts and SHA-256 per entry.
// Records arrive in chunks from a BackupSource and are written chunk by chunk; nothing collects
// the records of a store. Pure: storage, hashing and output are passed in.
import type { CollectionConfig, CollectionStores, Settings } from '../model/types';
import { ENTRY, FORMAT, FORMAT_VERSION, LINE_ENTRIES, mediaEntry, type FileInfo, type Manifest } from './format';
import { backupRecord, jsonLine, type BackupStore } from './records';
import { createZipStream, type ZipStream } from './zip';

export interface BackupMeta {
  config: CollectionConfig;
  settings: Settings;
  collectionId: string;
}

export interface BackupMediaFile {
  name: string;
  /** The file content in chunks. */
  read(): AsyncIterable<Uint8Array>;
}

export interface BackupSource {
  meta(): Promise<BackupMeta>;
  /** The records of a store in key order, in chunks. */
  records<S extends BackupStore>(store: S): AsyncIterable<ReadonlyArray<CollectionStores[S]>>;
  /** Media files in name order, in chunks. */
  media(): AsyncIterable<readonly BackupMediaFile[]>;
}

export interface WriteBackupOptions {
  includeMedia: boolean;
  /** Epoch ms of the backup (manifest createdAt, ZIP timestamps). */
  nowMs: number;
  app: { version: string; commit: string };
}

/** An incremental hash; `digest` returns lowercase hex. */
export interface Hasher {
  update(chunk: Uint8Array): void;
  digest(): Promise<string>;
}

export interface Checkpoint {
  entry: string;
  /** Records or files of this entry written so far. */
  done: number;
}

export interface WriteBackupDeps {
  createHasher(): Hasher;
  /** Receives the ZIP bytes in order. */
  write(chunk: Uint8Array): void;
  /** Called after every chunk (progress, cancel); may throw to stop. */
  checkpoint?(at: Checkpoint): Promise<void> | void;
}

const encoder = new TextEncoder();

/** A Hasher over a one-shot digest (Web Crypto has no incremental SHA-256): chunks are kept until digest. */
export function sha256Hasher(digest: (data: Uint8Array<ArrayBuffer>) => Promise<ArrayBuffer>): () => Hasher {
  return () => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    return {
      update(chunk) {
        chunks.push(chunk);
        size += chunk.length;
      },
      async digest() {
        const all = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks.splice(0)) {
          all.set(chunk, offset);
          offset += chunk.length;
        }
        const bytes = new Uint8Array(await digest(all));
        return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      },
    };
  };
}

class EntryWriter {
  private size = 0;
  private readonly hasher: Hasher;
  private readonly out;

  constructor(
    zip: ZipStream,
    readonly name: string,
    method: 'deflate' | 'store',
    deps: WriteBackupDeps,
  ) {
    this.hasher = deps.createHasher();
    this.out = zip.entry(name, method);
  }

  push(chunk: Uint8Array): void {
    this.size += chunk.length;
    this.hasher.update(chunk);
    this.out.push(chunk);
  }

  async end(): Promise<FileInfo> {
    this.out.end();
    return { size: this.size, sha256: await this.hasher.digest() };
  }
}

async function collect(
  source: BackupSource,
  store: 'decks' | 'presets' | 'notetypes',
): Promise<Array<Record<string, unknown>>> {
  const out: Array<Record<string, unknown>> = [];
  for await (const chunk of source.records(store)) for (const r of chunk) out.push(backupRecord(store, r));
  return out;
}

export async function writeBackup(
  source: BackupSource,
  options: WriteBackupOptions,
  deps: WriteBackupDeps,
): Promise<Manifest> {
  const zip = createZipStream((chunk) => {
    deps.write(chunk);
  }, new Date(options.nowMs));
  const files: Record<string, FileInfo> = {};
  const counts = { notes: 0, cards: 0, revlog: 0, media: 0 };

  // collection.json: the small structures (decks, presets, note types) as one document.
  const meta = await source.meta();
  const collection = {
    config: meta.config,
    settings: meta.settings,
    decks: await collect(source, 'decks'),
    presets: await collect(source, 'presets'),
    notetypes: await collect(source, 'notetypes'),
  };
  const head = new EntryWriter(zip, ENTRY.collection, 'deflate', deps);
  head.push(encoder.encode(JSON.stringify(collection)));
  files[ENTRY.collection] = await head.end();

  for (const [store, name] of LINE_ENTRIES) {
    const entry = new EntryWriter(zip, name, 'deflate', deps);
    for await (const chunk of source.records(store)) {
      if (chunk.length === 0) continue;
      entry.push(encoder.encode(chunk.map((r) => jsonLine(backupRecord(store, r))).join('')));
      counts[store] += chunk.length;
      await deps.checkpoint?.({ entry: name, done: counts[store] });
    }
    files[name] = await entry.end();
  }

  if (options.includeMedia) {
    for await (const chunk of source.media()) {
      for (const file of chunk) {
        const entry = new EntryWriter(zip, mediaEntry(file.name), 'store', deps);
        for await (const part of file.read()) entry.push(part);
        files[entry.name] = await entry.end();
        counts.media += 1;
        await deps.checkpoint?.({ entry: entry.name, done: counts.media });
      }
    }
  }

  const manifest: Manifest = {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    createdAt: new Date(options.nowMs).toISOString(),
    app: options.app,
    collectionId: meta.collectionId,
    scope: 'collection',
    includesMedia: options.includeMedia,
    counts,
    files,
  };
  const last = zip.entry(ENTRY.manifest, 'deflate');
  last.push(encoder.encode(JSON.stringify(manifest)));
  last.end();
  zip.end();
  return manifest;
}

/** All records of a backup in memory: for tests and the fixture generator. */
export interface BackupData extends BackupMeta {
  decks: Array<CollectionStores['decks']>;
  presets: Array<CollectionStores['presets']>;
  notetypes: Array<CollectionStores['notetypes']>;
  notes: Array<CollectionStores['notes']>;
  cards: Array<CollectionStores['cards']>;
  revlog: Array<CollectionStores['revlog']>;
  media: Array<{ name: string; bytes: Uint8Array }>;
}

async function* chunked<T>(items: readonly T[], size: number): AsyncIterable<readonly T[]> {
  for (let i = 0; i < items.length; i += size) {
    await Promise.resolve();
    yield items.slice(i, i + size);
  }
}

async function* once(bytes: Uint8Array): AsyncIterable<Uint8Array> {
  await Promise.resolve();
  yield bytes;
}

export function memorySource(data: BackupData, chunkSize = 2000): BackupSource {
  return {
    meta: () => Promise.resolve({ config: data.config, settings: data.settings, collectionId: data.collectionId }),
    records: <S extends BackupStore>(store: S) =>
      chunked(data[store] as unknown as ReadonlyArray<CollectionStores[S]>, chunkSize),
    media: () =>
      chunked(
        data.media.map((m): BackupMediaFile => ({
          name: m.name,
          read: () => once(m.bytes),
        })),
        chunkSize,
      ),
  };
}
