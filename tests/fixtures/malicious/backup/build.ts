// DS-05 malicious and malformed backups (spec §14.2, TC-052, TC-091), built from a valid backup
// by the tests that use them, so no binary files are committed. Each builder returns the bytes of
// a .recall file. Keep this file free of Node APIs.
import { unzipSync, zipSync, type Zippable } from 'fflate';
import { Sha256 } from '../../../../src/domain/backup/sha256';
import {
  memorySource,
  writeBackup,
  type BackupData,
  type WriteBackupOptions,
} from '../../../../src/domain/backup/write';
import { streamingSha256 } from '../../../../src/domain/backup/sha256';
import { FIXTURE_DATA, FIXTURE_OPTIONS } from '../../../../tools/gen-backup-fixture/fixture';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export async function backupBytes(
  data: BackupData = FIXTURE_DATA,
  options: WriteBackupOptions = FIXTURE_OPTIONS,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  await writeBackup(memorySource(data), options, { createHasher: streamingSha256, write: (c) => chunks.push(c) });
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export type Entries = Record<string, Uint8Array>;
export type ManifestJson = Record<string, unknown> & { files: Record<string, { size: number; sha256: string }> };

export function entriesOf(bytes: Uint8Array): Entries {
  return unzipSync(bytes);
}

export function manifestOf(entries: Entries): ManifestJson {
  return JSON.parse(decoder.decode(entries['manifest.json'])) as ManifestJson;
}

const hex = (bytes: Uint8Array): string => new Sha256().update(bytes).hex();

/**
 * Zips `entries` again (manifest last). With `relist`, the manifest's `files` are recomputed from
 * the entries, so only the change under test is wrong.
 */
export function rezip(
  entries: Entries,
  { relist = false, manifest }: { relist?: boolean; manifest?: ManifestJson } = {},
): Uint8Array {
  const m = manifest ?? manifestOf(entries);
  if (relist) {
    m.files = {};
    for (const [name, bytes] of Object.entries(entries)) {
      if (name !== 'manifest.json') m.files[name] = { size: bytes.length, sha256: hex(bytes) };
    }
  }
  const zippable: Zippable = {};
  for (const [name, bytes] of Object.entries(entries)) if (name !== 'manifest.json') zippable[name] = bytes;
  zippable['manifest.json'] = encoder.encode(JSON.stringify(m));
  return zipSync(zippable, { level: 6 });
}

export function lines(entries: Entries, name: string): Array<Record<string, unknown>> {
  return decoder
    .decode(entries[name])
    .split('\n')
    .filter((l) => l !== '')
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

export function jsonl(records: readonly unknown[]): Uint8Array {
  return encoder.encode(records.map((r) => `${JSON.stringify(r)}\n`).join(''));
}

/** Sets the uncompressed size of `name` in its local header and the central directory. */
export function patchDeclaredSize(bytes: Uint8Array, name: string, size: number): Uint8Array {
  const out = Uint8Array.from(bytes);
  const view = new DataView(out.buffer);
  const wanted = encoder.encode(name);
  const matches = (at: number, length: number): boolean =>
    length === wanted.length && wanted.every((b, i) => out[at + i] === b);
  for (let i = 0; i + 46 <= out.length; i += 1) {
    const sig = view.getUint32(i, true);
    if (sig === 0x02014b50 && matches(i + 46, view.getUint16(i + 28, true))) view.setUint32(i + 24, size, true);
    if (sig === 0x04034b50 && i + 30 <= out.length && matches(i + 30, view.getUint16(i + 26, true))) {
      view.setUint32(i + 22, size, true);
    }
  }
  return out;
}

export interface MaliciousBackup {
  name: string;
  build(): Promise<Uint8Array>;
  code: 'IMPORT_CORRUPT' | 'BACKUP_VERSION_UNSUPPORTED';
  reason: string;
  /** Rejected already by import.inspect (structure, manifest, collection.json). */
  atInspect: boolean;
}

async function withEntries(change: (e: Entries) => void, relist: boolean): Promise<Uint8Array> {
  const entries = entriesOf(await backupBytes());
  change(entries);
  return rezip(entries, { relist });
}

const zeros = (n: number): Uint8Array => new Uint8Array(n);

/** TC-052 (tampered or truncated) and TC-091 (ZIP bomb, traversal) cases. */
export const MALICIOUS: MaliciousBackup[] = [
  {
    name: 'tampered checksum',
    code: 'IMPORT_CORRUPT',
    reason: 'checksum',
    atInspect: false,
    build: () =>
      withEntries((e) => {
        const notes = Uint8Array.from(e['notes.jsonl'] ?? []);
        notes[10] = (notes[10] ?? 0) ^ 1; // same size, different hash
        e['notes.jsonl'] = notes;
      }, false),
  },
  {
    name: 'missing entry',
    code: 'IMPORT_CORRUPT',
    reason: 'missingEntry',
    atInspect: true,
    build: () =>
      withEntries((e) => {
        delete e['media/dog.png'];
      }, false),
  },
  {
    name: 'entry not in the manifest',
    code: 'IMPORT_CORRUPT',
    reason: 'unlistedEntry',
    atInspect: true,
    build: () =>
      withEntries((e) => {
        e['media/extra.png'] = zeros(4);
      }, false),
  },
  {
    name: 'bad JSON line',
    code: 'IMPORT_CORRUPT',
    reason: 'json',
    atInspect: false,
    build: () =>
      withEntries((e) => {
        e['cards.jsonl'] = new Uint8Array([...(e['cards.jsonl'] ?? []), ...encoder.encode('{"id": 1,\n')]);
      }, true),
  },
  {
    name: 'record against the schema',
    code: 'IMPORT_CORRUPT',
    reason: 'schema',
    atInspect: false,
    build: () =>
      withEntries((e) => {
        e['cards.jsonl'] = jsonl(lines(e, 'cards.jsonl').map((c, i) => (i === 1 ? { ...c, queue: 9 } : c)));
      }, true),
  },
  {
    name: 'dangling reference (card → note)',
    code: 'IMPORT_CORRUPT',
    reason: 'reference',
    atInspect: false,
    build: () =>
      withEntries((e) => {
        e['cards.jsonl'] = jsonl(lines(e, 'cards.jsonl').map((c, i) => (i === 0 ? { ...c, nid: 42 } : c)));
      }, true),
  },
  {
    name: 'dangling reference (note → note type)',
    code: 'IMPORT_CORRUPT',
    reason: 'reference',
    atInspect: false,
    build: () =>
      withEntries((e) => {
        e['notes.jsonl'] = jsonl(lines(e, 'notes.jsonl').map((n, i) => (i === 2 ? { ...n, mid: 77 } : n)));
      }, true),
  },
  {
    name: 'dangling reference (deck → preset)',
    code: 'IMPORT_CORRUPT',
    reason: 'reference',
    atInspect: true,
    build: () =>
      withEntries((e) => {
        const collection = JSON.parse(decoder.decode(e['collection.json'])) as {
          decks: Array<Record<string, unknown>>;
        };
        const first = collection.decks[0];
        if (first) first.conf = 99;
        e['collection.json'] = encoder.encode(JSON.stringify(collection));
      }, true),
  },
  {
    name: 'counts differ from the manifest',
    code: 'IMPORT_CORRUPT',
    reason: 'count',
    atInspect: false,
    build: () =>
      withEntries((e) => {
        e['revlog.jsonl'] = jsonl(lines(e, 'revlog.jsonl').slice(1));
      }, true),
  },
  {
    name: 'not a ZIP file',
    code: 'IMPORT_CORRUPT',
    reason: 'notZip',
    atInspect: true,
    build: () => Promise.resolve(encoder.encode('{"format": "recall-backup"}')),
  },
  {
    name: 'no manifest',
    code: 'IMPORT_CORRUPT',
    reason: 'manifest',
    atInspect: true,
    build: async () => {
      const e = entriesOf(await backupBytes());
      delete e['manifest.json'];
      return zipSync(e);
    },
  },
  {
    name: 'wrong format',
    code: 'IMPORT_CORRUPT',
    reason: 'format',
    atInspect: true,
    build: async () => {
      const e = entriesOf(await backupBytes());
      return rezip(e, { manifest: { ...manifestOf(e), format: 'anki-package' } });
    },
  },
  {
    name: 'newer formatVersion',
    code: 'BACKUP_VERSION_UNSUPPORTED',
    reason: 'formatVersion',
    atInspect: true,
    build: async () => {
      const e = entriesOf(await backupBytes());
      return rezip(e, { manifest: { ...manifestOf(e), formatVersion: 2 } });
    },
  },
  {
    name: 'ZIP bomb (declares 16 bytes, inflates to 8 MB)',
    code: 'IMPORT_CORRUPT',
    reason: 'sizeMismatch',
    atInspect: false,
    build: async () => {
      const e = entriesOf(await backupBytes());
      e['media/bomb.bin'] = zeros(8 * 1024 * 1024);
      const m = manifestOf(e);
      m.files['media/bomb.bin'] = { size: 16, sha256: hex(zeros(16)) };
      m.counts = { ...(m.counts as Record<string, number>), media: 3 };
      return patchDeclaredSize(rezip(e, { manifest: m }), 'media/bomb.bin', 16);
    },
  },
  {
    name: 'ZIP bomb (declares more than 4 GB)',
    code: 'IMPORT_CORRUPT',
    reason: 'tooLarge',
    atInspect: true,
    build: async () => {
      const e = entriesOf(await backupBytes());
      e['media/a.bin'] = zeros(1024);
      e['media/b.bin'] = zeros(1024);
      const bytes = rezip(e, { relist: true });
      return patchDeclaredSize(patchDeclaredSize(bytes, 'media/a.bin', 0xfffffff0), 'media/b.bin', 0xfffffff0);
    },
  },
  ...['../evil.png', '/etc/passwd', 'media\\evil.png', 'media/../../evil', 'media/a\u0000b', 'media/'].map(
    (entry): MaliciousBackup => ({
      name: `entry name ${JSON.stringify(entry)}`,
      code: 'IMPORT_CORRUPT',
      reason: 'entryName',
      atInspect: true,
      build: () =>
        withEntries((e) => {
          e[entry] = zeros(4);
        }, true),
    }),
  ),
];
