// TC-175, TC-177, TC-179: export.run(kind 'backup') against a fake-indexeddb collection (FR-132,
// §8.5, NFR-PERF-006). Plan IU-012.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Manifest } from '../../../src/domain/backup/format';
import type { Card, MediaFile, Note, RevlogEntry } from '../../../src/domain/model/types';
import { methods as ioMethods } from '../../../src/worker/rpc/methods/io';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { exportBackup } from '../../../src/worker/services/io/backup/writer';
import { closeCollectionDb, collectionDb, openCollection } from '../../../src/worker/services/collection';
import { createReader, type Reader } from '../../../src/worker/store/repo';
import { prepareCollection } from '../../../src/worker/store/migrations';
import type { Progress } from '../../../src/shared/rpc';

const NAME = 'recall-backup-writer';
const NOW = Date.UTC(2026, 11, 18, 9, 41);

const services = {
  lock: { state: 'writer', assertWriter: () => undefined },
  activeDatabase: NAME,
} as unknown as WorkerServices;

function context(progress: Progress[] = []): MethodContext {
  return {
    services,
    signal: new AbortController().signal,
    progress: (p) => progress.push(p),
    throwIfCancelled: () => undefined,
  };
}

const env = { now: () => NOW, timezoneOffset: () => -60, randomUUID: () => '00000000-0000-4000-8000-000000000001' };

function note(i: number, mid: number): Note {
  return {
    id: 1_700_000_000_000 + i,
    guid: `g${String(i)}`,
    mid,
    mod: 1_700_000_000,
    tags: ['t'],
    fields: [`front ${String(i)}`, 'back'],
    sfld: `front ${String(i)}`,
    csum: 123,
    searchText: `front ${String(i)}\u001fback`,
    ...(i === 0 ? { extra: { futureNoteField: 'kept' } } : {}),
  };
}

function card(i: number): Card {
  return {
    id: 1_700_000_100_000 + i,
    nid: 1_700_000_000_000 + i,
    did: 1,
    ord: 0,
    mod: 1_700_000_000,
    type: 2,
    queue: 2,
    due: 100 + i,
    ivl: 10,
    factor: 2500,
    reps: 3,
    lapses: 0,
    left: 0,
    odue: 0,
    odid: 0,
    flags: 0,
    ...(i === 1 ? { fsrs: { s: 12.5, d: 5.1 } } : {}),
  };
}

function revlog(i: number): RevlogEntry {
  return {
    id: 1_700_000_200_000 + i,
    cid: 1_700_000_100_000 + i,
    ease: 3,
    ivl: 10,
    lastIvl: 4,
    factor: 2500,
    time: 4000,
    type: 1,
  };
}

async function seed(n: number, media: Array<[string, Uint8Array]> = []): Promise<void> {
  await openCollection(services, env);
  const db = await collectionDb(services);
  const [notetype] = (await db.getAll('notetypes')) as Array<{ id: number }>;
  const mid = notetype?.id ?? 0;
  const tx = db.transaction(['notes', 'cards', 'revlog', 'media', 'dailyStats', 'undo'], 'readwrite');
  for (let i = 0; i < n; i += 1) {
    void tx.objectStore('notes').put(note(i, mid));
    void tx.objectStore('cards').put(card(i));
    void tx.objectStore('revlog').put(revlog(i));
  }
  for (const [name, bytes] of media) {
    const file: MediaFile = {
      name,
      blob: new Blob([Uint8Array.from(bytes)]),
      sha1: 'x'.repeat(40),
      size: bytes.length,
      mtime: 1,
    };
    void tx.objectStore('media').put(file);
  }
  void tx.objectStore('dailyStats').put({
    day: 1,
    did: 1,
    count: 1,
    timeMs: 1,
    byType: [0, 1, 0, 0, 0],
    again: 0,
    youngCorrect: 1,
    youngTotal: 1,
    matureCorrect: 0,
    matureTotal: 0,
    introduced: 0,
  });
  void tx.objectStore('undo').put({ label: 'x', ops: [], created: 1 });
  await tx.done;
}

async function run(params: Record<string, unknown> = {}): Promise<{ blob: Blob; fileName: string }> {
  const fn = ioMethods['export.run'];
  if (!fn) throw new Error('export.run missing');
  return (await fn({ kind: 'backup', ...params }, context())) as { blob: Blob; fileName: string };
}

async function unzip(blob: Blob): Promise<Record<string, Uint8Array>> {
  return unzipSync(new Uint8Array(await blob.arrayBuffer()));
}

const decode = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes);
const lines = (bytes: Uint8Array | undefined): Array<Record<string, unknown>> =>
  decode(bytes)
    .split('\n')
    .filter((l) => l !== '')
    .map((l) => JSON.parse(l) as Record<string, unknown>);

async function hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  (await prepareCollection(NAME)).close();
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-175 backup writer (FR-132, §8.5)', () => {
  it('writes the §8.5 entries with the manifest last, counts and SHA-256 matching', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    await seed(5, [
      ['a.png', png],
      ['b c.mp3', new Uint8Array([9])],
    ]);
    const { blob, fileName } = await run();
    expect(blob.type).toBe('application/zip');
    expect(fileName).toMatch(/^recall-backup-\d{4}-\d{2}-\d{2}-\d{4}\.recall$/);

    const entries = await unzip(blob);
    const names = Object.keys(entries);
    expect(names).toEqual([
      'collection.json',
      'notes.jsonl',
      'cards.jsonl',
      'revlog.jsonl',
      'media/a.png',
      'media/b c.mp3',
      'manifest.json',
    ]);
    const manifest = JSON.parse(decode(entries['manifest.json'])) as Manifest;
    expect(manifest).toMatchObject({
      format: 'recall-backup',
      formatVersion: 1,
      collectionId: env.randomUUID(),
      scope: 'collection',
      includesMedia: true,
      counts: { notes: 5, cards: 5, revlog: 5, media: 2 },
    });
    expect(manifest.app.version).toMatch(/^\d+\.\d+\.\d+/);
    for (const name of names.slice(0, -1)) {
      const bytes = entries[name] ?? new Uint8Array();
      expect(manifest.files[name]).toEqual({ size: bytes.length, sha256: await hex(bytes) });
    }
    expect(entries['media/a.png']).toEqual(png);
  });

  it('excludes derived note fields, dailyStats and undo; keeps unknown fields (BR-063)', async () => {
    await seed(3);
    const entries = await unzip((await run()).blob);
    const notes = lines(entries['notes.jsonl']);
    expect(notes).toHaveLength(3);
    for (const n of notes) {
      expect(n).not.toHaveProperty('sfld');
      expect(n).not.toHaveProperty('csum');
      expect(n).not.toHaveProperty('searchText');
      expect(n).not.toHaveProperty('extra');
    }
    expect(notes[0]).toMatchObject({ futureNoteField: 'kept', fields: ['front 0', 'back'] });
    expect(lines(entries['cards.jsonl'])[1]).toMatchObject({ fsrs: { s: 12.5, d: 5.1 } });
    expect(Object.keys(entries).some((n) => /daily|undo/i.test(n))).toBe(false);

    const collection = JSON.parse(decode(entries['collection.json'])) as Record<string, unknown[]>;
    expect(Object.keys(collection)).toEqual(['config', 'settings', 'decks', 'presets', 'notetypes']);
    expect(collection.decks).toHaveLength(1);
    expect(collection.notetypes).toHaveLength(5);
  });

  it('uses the local time for the file name and reports progress', async () => {
    await seed(2);
    const progress: Progress[] = [];
    const result = await exportBackup(context(progress), { includeMedia: true }, env);
    expect(result.fileName).toBe('recall-backup-2026-12-18-1041.recall');
    expect(progress.at(-1)).toEqual({ phase: 'backup.write', done: 6, total: 6 });
  });

  it.each<[Record<string, unknown>, string]>([
    [{ scope: 'deck' }, 'deck scope (FR-134, not in release 1)'],
    [{ options: { includeMedia: 'no' } }, 'includeMedia not a boolean'],
    [{ options: 3 }, 'options not an object'],
  ])('rejects %o (%s) with VALIDATION', async (params) => {
    await seed(1);
    await expect(run(params)).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});

describe('export.run options', () => {
  it('writes the app version and commit the page passes (FR-127)', async () => {
    await seed(1);
    const entries = await unzip((await run({ options: { app: { version: '1.2.3', commit: 'abc123' } } })).blob);
    const manifest = JSON.parse(decode(entries['manifest.json'])) as Manifest;
    expect(manifest.app).toEqual({ version: '1.2.3', commit: 'abc123' });
  });

  it('rejects a malformed app', async () => {
    await seed(1);
    await expect(run({ options: { app: { version: 1 } } })).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});

describe('TC-177 backup without media', () => {
  it('omits media entries and sets includesMedia=false', async () => {
    await seed(1, [['a.png', new Uint8Array([1])]]);
    const entries = await unzip((await run({ options: { includeMedia: false } })).blob);
    expect(Object.keys(entries).filter((n) => n.startsWith('media/'))).toEqual([]);
    const manifest = JSON.parse(decode(entries['manifest.json'])) as Manifest;
    expect(manifest.includesMedia).toBe(false);
    expect(manifest.counts.media).toBe(0);
    expect(Object.keys(manifest.files)).toEqual(['collection.json', 'notes.jsonl', 'cards.jsonl', 'revlog.jsonl']);
  });
});

describe('TC-179 records are read in chunks (NFR-PERF-006)', () => {
  it('a 50k-card collection is read through bounded key-range reads only', async () => {
    const N = 50_000;
    await seed(N);
    const db = await collectionDb(services);
    const real = createReader(db);
    const calls: Array<{ store: string; query: unknown; count: number | undefined }> = [];
    const spy: Reader = {
      ...real,
      getAll: (store, query, count) => {
        calls.push({ store, query, count });
        return real.getAll(store, query, count);
      },
      getAllFromIndex: () => {
        throw new Error('the writer must not read by index');
      },
    };
    const progress: Progress[] = [];
    const result = await exportBackup(context(progress), { includeMedia: true }, env, () => spy);

    const records = calls.filter((c) => ['notes', 'cards', 'revlog'].includes(c.store));
    expect(records.length).toBeGreaterThan(3 * (N / 2000) - 1);
    for (const c of records) {
      expect(c.count).toBeGreaterThan(0);
      expect(c.count).toBeLessThanOrEqual(2000);
    }
    // Every read after the first of a store continues after the last key (a key range, not a full scan).
    for (const store of ['notes', 'cards', 'revlog']) {
      const reads = records.filter((c) => c.store === store);
      expect(reads[0]?.query ?? null).toBeNull();
      for (const c of reads.slice(1)) expect(c.query).toBeInstanceOf(IDBKeyRange);
    }
    // Progress after every chunk, the last one complete.
    expect(progress.length).toBeGreaterThanOrEqual(3 * (N / 2000));
    expect(progress.at(-1)).toEqual({ phase: 'backup.write', done: 3 * N, total: 3 * N });

    const manifest = JSON.parse(decode((await unzip(result.blob))['manifest.json'])) as Manifest;
    expect(manifest.counts).toEqual({ notes: N, cards: N, revlog: N, media: 0 });
  }, 120_000);

  it('cancelling between chunks stops the export with CANCELLED', async () => {
    await seed(5000);
    let checks = 0;
    const ctx: MethodContext = {
      ...context(),
      throwIfCancelled: () => {
        checks += 1;
        if (checks > 2) throw Object.assign(new Error('cancelled'), { code: 'CANCELLED' });
      },
    };
    await expect(exportBackup(ctx, { includeMedia: true }, env)).rejects.toMatchObject({ code: 'CANCELLED' });
  });
});
