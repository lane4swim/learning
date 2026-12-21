// The pieces of the backup validator (plan IU-016): the schema interpreter agrees with Ajv on the
// format's own schemas, entry names follow SEC-006, and the line reader keeps the SEC-005 limit.
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import {
  SCHEMAS,
  SCHEMA_KEYWORDS,
  createLineReader,
  entryNameProblem,
  readBackupDirectory,
  readCollection,
  readZipDirectory,
  scanBackup,
  schemaError,
  type ByteSource,
} from '../../../src/domain/backup/validate';
import { streamingSha256 } from '../../../src/domain/backup/sha256';
import { backupBytes, entriesOf, jsonl, lines, manifestOf, rezip } from '../../fixtures/malicious/backup/build';

const ajv = new Ajv2020({ allErrors: true, strict: false });
const decoder = new TextDecoder();

/** Small changes that a valid record may or may not survive. */
function mutations(record: Record<string, unknown>): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const [key, value] of Object.entries(record)) {
    out.push(Object.fromEntries(Object.entries(record).filter(([k]) => k !== key)));
    out.push({ ...record, [key]: typeof value === 'number' ? String(value) : 1.5 });
    out.push({ ...record, [key]: null });
    if (typeof value === 'number') out.push({ ...record, [key]: -1 }, { ...record, [key]: 2 ** 60 });
    if (Array.isArray(value)) out.push({ ...record, [key]: [...(value as unknown[]), { bad: true }] });
  }
  out.push({ ...record, unknownField: { kept: true } });
  return out;
}

describe('schema interpreter', () => {
  it('knows every keyword the format schemas use', () => {
    const used = new Set<string>();
    const walk = (node: unknown, names: boolean): void => {
      if (Array.isArray(node)) for (const item of node) walk(item, false);
      else if (typeof node === 'object' && node !== null) {
        for (const [key, value] of Object.entries(node)) {
          if (!names) used.add(key);
          // Children of properties / $defs are names, their values are schemas again.
          walk(value, !names && (key === 'properties' || key === '$defs'));
        }
      }
    };
    for (const schema of Object.values(SCHEMAS)) walk(schema, false);
    expect([...used].filter((k) => !SCHEMA_KEYWORDS.includes(k))).toEqual([]);
  });

  it('agrees with Ajv on valid and mutated records of every schema', async () => {
    const e = entriesOf(await backupBytes());
    const collection = JSON.parse(decoder.decode(e['collection.json'])) as Record<string, unknown>;
    const samples: Array<[keyof typeof SCHEMAS, Record<string, unknown>]> = [
      ['manifest', manifestOf(e)],
      ['collection', collection],
      ...lines(e, 'notes.jsonl').map((r) => ['notes', r] as [keyof typeof SCHEMAS, Record<string, unknown>]),
      ...lines(e, 'cards.jsonl').map((r) => ['cards', r] as [keyof typeof SCHEMAS, Record<string, unknown>]),
      ...lines(e, 'revlog.jsonl').map((r) => ['revlog', r] as [keyof typeof SCHEMAS, Record<string, unknown>]),
    ];
    for (const deck of collection.decks as Array<Record<string, unknown>>) {
      for (const changed of mutations(deck)) samples.push(['collection', { ...collection, decks: [changed] }]);
    }
    for (const preset of collection.presets as Array<Record<string, unknown>>) {
      for (const changed of mutations(preset)) samples.push(['collection', { ...collection, presets: [changed] }]);
    }
    for (const type of collection.notetypes as Array<Record<string, unknown>>) {
      for (const changed of mutations(type)) samples.push(['collection', { ...collection, notetypes: [changed] }]);
    }
    for (const changed of mutations(collection.config as Record<string, unknown>)) {
      samples.push(['collection', { ...collection, config: changed }]);
    }
    let rejected = 0;
    for (const [kind, sample] of [...samples]) {
      if (kind !== 'collection') for (const changed of mutations(sample)) samples.push([kind, changed]);
    }
    const compiled = new Map(Object.entries(SCHEMAS).map(([k, s]) => [k, ajv.compile(s as object)] as const));
    for (const [kind, sample] of samples) {
      const ours = schemaError(SCHEMAS[kind], sample) === null;
      const theirs = compiled.get(kind)?.(sample) === true;
      expect({ kind, sample, valid: ours }).toEqual({ kind, sample, valid: theirs });
      if (!ours) rejected += 1;
    }
    expect(samples.length).toBeGreaterThan(500);
    expect(rejected).toBeGreaterThan(200);
  });
});

describe('entry names (SEC-006)', () => {
  // [name, problem or null, why]
  const rows: Array<[string, string | null, string]> = [
    ['manifest.json', null, 'fixed entry'],
    ['cards.jsonl', null, 'fixed entry'],
    ['media/dog.png', null, 'media file'],
    ['media/Haus – groß.mp3', null, 'Unicode media name'],
    ['media/a/b.png', 'media name', 'no folders inside media/'],
    ['other.txt', 'unknown entry', 'not part of the format'],
    ['../x', 'path segment', 'parent folder'],
    ['media/./x.png', 'path segment', 'current folder'],
    ['media//x.png', 'path segment', 'empty segment'],
    ['/x', 'absolute path', 'leading slash'],
    ['media\\x.png', 'backslash', 'Windows separator'],
    ['media/x\u0007.png', 'control character', 'control character'],
    ['', 'empty', 'empty name'],
  ];
  it.each(rows)('%j → %s (%s)', (name, problem) => {
    expect(entryNameProblem(name)).toBe(problem);
  });
});

describe('line reader (SEC-005)', () => {
  const encode = (text: string) => new TextEncoder().encode(text);

  it('splits records across chunk borders, with or without a final newline', () => {
    const reader = createLineReader('x.jsonl', 1024);
    expect(reader.push(encode('{"a":1}\n{"b"'))).toEqual([{ a: 1 }]);
    expect(reader.push(encode(':2}\n\n{"c":"ü'))).toEqual([{ b: 2 }]);
    expect(reader.push(encode('"}'))).toEqual([]);
    expect(reader.end()).toEqual([{ c: 'ü' }]);
  });

  it('refuses a line over the limit before it is complete', () => {
    const reader = createLineReader('x.jsonl', 10);
    expect(() => reader.push(encode('{"a":"0123456789'))).toThrow(expect.objectContaining({ reason: 'lineTooLong' }));
  });

  it('refuses invalid UTF-8 and invalid JSON', () => {
    expect(() => createLineReader('x.jsonl', 100).push(Uint8Array.from([0xff, 10]))).toThrow(
      expect.objectContaining({ reason: 'json' }),
    );
    expect(() => createLineReader('x.jsonl', 100).push(encode('{a}\n'))).toThrow(
      expect.objectContaining({ reason: 'json' }),
    );
  });
});

describe('ZIP directory', () => {
  it('lists the entries of a backup with their sizes', async () => {
    const bytes = await backupBytes();
    const source = { size: bytes.length, read: (o: number, l: number) => Promise.resolve(bytes.subarray(o, o + l)) };
    const entries = await readZipDirectory(source);
    expect(entries.map((e) => e.name)).toEqual(Object.keys(entriesOf(bytes)));
    const manifest = entries.find((e) => e.name === 'manifest.json');
    expect(manifest?.size).toBe(entriesOf(bytes)['manifest.json']?.length);
  });
});

describe('scanBackup without a hasher (#64: the write pass after a verified validation pass)', () => {
  const sourceOf = (bytes: Uint8Array): ByteSource => ({
    size: bytes.length,
    read: (offset, length) => Promise.resolve(bytes.slice(offset, offset + length)),
  });

  async function scan(bytes: Uint8Array, hasher: typeof streamingSha256 | null) {
    const source = sourceOf(bytes);
    const directory = await readBackupDirectory(source);
    const { refs } = await readCollection(source, directory, streamingSha256);
    return scanBackup(source, directory, refs, { hasher, chunkSize: 2000 });
  }

  it('skips the checksums of the record and media entries', async () => {
    const entries = entriesOf(await backupBytes());
    const manifest = manifestOf(entries);
    const notes = manifest.files['notes.jsonl'];
    if (!notes) throw new Error('notes.jsonl missing');
    notes.sha256 = '0'.repeat(64);
    const bytes = rezip(entries, { manifest });
    await expect(scan(bytes, streamingSha256)).rejects.toMatchObject({ reason: 'checksum' });
    await expect(scan(bytes, null)).resolves.toBeUndefined();
  });

  it('still checks every record and the counts', async () => {
    const entries = entriesOf(await backupBytes());
    entries['notes.jsonl'] = jsonl([...lines(entries, 'notes.jsonl').slice(1), { id: 'not a number' }]);
    const bytes = rezip(entries, { relist: true });
    await expect(scan(bytes, null)).rejects.toMatchObject({ reason: 'schema' });
  });
});
