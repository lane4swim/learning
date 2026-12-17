// Backup writer core (§8.5, ADR-011): entry order, records as written, manifest last with counts
// and SHA-256, ZIP methods, file name. Plan IU-012 (supports TC-175/TC-177/TC-179).
import { unzipSync, Unzip, UnzipInflate, UnzipPassThrough } from 'fflate';
import { describe, expect, it } from 'vitest';
import { FIXTURE_DATA, FIXTURE_OPTIONS } from '../../../tools/gen-backup-fixture/fixture';
import { backupFileName, FORMAT, FORMAT_VERSION, type Manifest } from './format';
import { backupRecord } from './records';
import { memorySource, sha256Hasher, writeBackup, type BackupData } from './write';

const sha256 = sha256Hasher((data) => crypto.subtle.digest('SHA-256', data));

async function write(data: BackupData, includeMedia = true): Promise<{ zip: Uint8Array; manifest: Manifest }> {
  const chunks: Uint8Array[] = [];
  const manifest = await writeBackup(
    memorySource(data, 2),
    { ...FIXTURE_OPTIONS, includeMedia },
    {
      createHasher: sha256,
      write: (chunk) => chunks.push(chunk),
    },
  );
  const zip = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    zip.set(c, offset);
    offset += c.length;
  }
  return { zip, manifest };
}

/** Entry names in file order with their compression method (0 stored, 8 deflate). */
function entryMethods(zip: Uint8Array): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  const unzip = new Unzip((file) => {
    out.push([file.name, file.compression]);
  });
  unzip.register(UnzipInflate);
  unzip.register(UnzipPassThrough);
  unzip.push(zip, true);
  return out;
}

const text = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes);
const lines = (bytes: Uint8Array | undefined): unknown[] =>
  text(bytes)
    .split('\n')
    .filter((l) => l !== '')
    .map((l) => JSON.parse(l) as unknown);

async function hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

describe('writeBackup (§8.5)', () => {
  it('writes the entries in order, manifest last; JSON deflated, media stored', async () => {
    const { zip } = await write(FIXTURE_DATA);
    expect(entryMethods(zip)).toEqual([
      ['collection.json', 8],
      ['notes.jsonl', 8],
      ['cards.jsonl', 8],
      ['revlog.jsonl', 8],
      ...FIXTURE_DATA.media.map((m): [string, number] => [`media/${m.name}`, 0]),
      ['manifest.json', 8],
    ]);
  });

  it('the manifest has format, version, counts and SHA-256 of every other entry', async () => {
    const { zip, manifest } = await write(FIXTURE_DATA);
    const entries = unzipSync(zip);
    expect(JSON.parse(text(entries['manifest.json']))).toEqual(manifest);
    expect(manifest).toMatchObject({
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      createdAt: new Date(FIXTURE_OPTIONS.nowMs).toISOString(),
      app: FIXTURE_OPTIONS.app,
      collectionId: FIXTURE_DATA.collectionId,
      scope: 'collection',
      includesMedia: true,
      counts: {
        notes: FIXTURE_DATA.notes.length,
        cards: FIXTURE_DATA.cards.length,
        revlog: FIXTURE_DATA.revlog.length,
        media: FIXTURE_DATA.media.length,
      },
    });
    const names = Object.keys(entries).filter((n) => n !== 'manifest.json');
    expect(Object.keys(manifest.files).sort()).toEqual(names.sort());
    for (const name of names) {
      const bytes = entries[name] ?? new Uint8Array();
      expect(manifest.files[name]).toEqual({ size: bytes.length, sha256: await hex(bytes) });
    }
  });

  it('writes collection.json and the JSON Lines records as §8.5 defines them', async () => {
    const entries = unzipSync((await write(FIXTURE_DATA)).zip);
    expect(JSON.parse(text(entries['collection.json']))).toEqual({
      config: FIXTURE_DATA.config,
      settings: FIXTURE_DATA.settings,
      decks: FIXTURE_DATA.decks.map((d) => backupRecord('decks', d)),
      presets: FIXTURE_DATA.presets.map((p) => backupRecord('presets', p)),
      notetypes: FIXTURE_DATA.notetypes.map((n) => backupRecord('notetypes', n)),
    });
    expect(lines(entries['notes.jsonl'])).toEqual(FIXTURE_DATA.notes.map((n) => backupRecord('notes', n)));
    expect(lines(entries['cards.jsonl'])).toEqual(FIXTURE_DATA.cards.map((c) => backupRecord('cards', c)));
    expect(lines(entries['revlog.jsonl'])).toEqual(FIXTURE_DATA.revlog.map((r) => backupRecord('revlog', r)));
    for (const m of FIXTURE_DATA.media) expect(entries[`media/${m.name}`]).toEqual(m.bytes);
    // UTF-8 without BOM, one object per line, '\n' separated and terminated.
    const raw = text(entries['notes.jsonl']);
    expect(raw.charCodeAt(0)).toBe('{'.charCodeAt(0));
    expect(raw.endsWith('}\n')).toBe(true);
    expect(raw.includes('\r')).toBe(false);
  });

  it('without media: no media entries, includesMedia false, media count 0', async () => {
    const { zip, manifest } = await write(FIXTURE_DATA, false);
    expect(Object.keys(unzipSync(zip)).filter((n) => n.startsWith('media/'))).toEqual([]);
    expect(manifest.includesMedia).toBe(false);
    expect(manifest.counts.media).toBe(0);
  });

  it('an empty collection gives empty JSON Lines entries', async () => {
    const empty: BackupData = { ...FIXTURE_DATA, notes: [], cards: [], revlog: [], media: [] };
    const { zip, manifest } = await write(empty);
    const entries = unzipSync(zip);
    expect(entries['notes.jsonl']).toEqual(new Uint8Array());
    expect(manifest.counts).toEqual({ notes: 0, cards: 0, revlog: 0, media: 0 });
  });

  it('calls the checkpoint between record chunks, never with all records at once', async () => {
    const seen: Array<[string, number]> = [];
    await writeBackup(memorySource(FIXTURE_DATA, 2), FIXTURE_OPTIONS, {
      createHasher: sha256,
      write: () => undefined,
      checkpoint: (p) => {
        seen.push([p.entry, p.done]);
      },
    });
    expect(seen.filter(([e]) => e === 'notes.jsonl').map(([, d]) => d)).toEqual(
      FIXTURE_DATA.notes.map((_, i) => i + 1).filter((n) => n % 2 === 0 || n === FIXTURE_DATA.notes.length),
    );
  });
});

describe('backupRecord', () => {
  it('drops the derived note fields and returns extra fields to the top level (BR-063)', () => {
    expect(
      backupRecord('notes', {
        id: 1,
        guid: 'g',
        mid: 2,
        mod: 3,
        tags: [],
        fields: ['a'],
        sfld: 'a',
        csum: 9,
        searchText: 'a',
        extra: { future: { x: 1 } },
      }),
    ).toEqual({ future: { x: 1 }, id: 1, guid: 'g', mid: 2, mod: 3, tags: [], fields: ['a'] });
  });

  it('a known field wins over an extra field of the same name; usn is never written', () => {
    const card = { ...FIXTURE_DATA.cards[0], usn: 5, extra: { due: 'x', flagsV2: 1 } };
    const written = backupRecord('cards', card as never);
    expect(written).toMatchObject({ due: FIXTURE_DATA.cards[0]?.due, flagsV2: 1 });
    expect(written).not.toHaveProperty('usn');
    expect(written).not.toHaveProperty('extra');
  });
});

describe('backupFileName (§8.5)', () => {
  it.each([
    [Date.UTC(2026, 11, 18, 10, 5), 0, 'recall-backup-2026-12-18-1005.recall'],
    [Date.UTC(2026, 11, 18, 23, 30), -60, 'recall-backup-2026-12-19-0030.recall'],
    [Date.UTC(2026, 0, 1, 3, 0), 300, 'recall-backup-2025-12-31-2200.recall'],
  ])('%i with offset %i → %s', (now, offset, name) => {
    expect(backupFileName(now, offset)).toBe(name);
  });
});
