// Backup validation (BR-065, SEC-005, SEC-006; plan IU-016). Reads a .recall file through its ZIP
// central directory (the file is random-access), so names, sizes and the entry count are checked
// before a byte is inflated. Entries stream through a size-capped inflater; JSON Lines are split
// with a line-length limit; records are checked against the JSON Schemas of docs/backup-format/
// by a small interpreter (no code generation, §12.3) and their references are resolved.
// Pure: the file, hashing and the sinks are passed in.
import { Inflate } from 'fflate';
import cardSchema from '../../../docs/backup-format/v1/card.schema.json';
import collectionSchema from '../../../docs/backup-format/v1/collection.schema.json';
import manifestSchema from '../../../docs/backup-format/v1/manifest.schema.json';
import noteSchema from '../../../docs/backup-format/v1/note.schema.json';
import revlogSchema from '../../../docs/backup-format/v1/revlog.schema.json';
import { isMediaName } from '../media/names';
import { ENTRY, FORMAT, FORMAT_VERSION, LINE_ENTRIES, MEDIA_PREFIX, type Manifest } from './format';
import type { Hasher } from './write';

// ---------------------------------------------------------------------------------------------
// Problems and limits

export type ProblemReason =
  | 'notZip'
  | 'zip64'
  | 'encrypted'
  | 'method'
  | 'entryName'
  | 'duplicateEntry'
  | 'tooManyEntries'
  | 'tooLarge'
  | 'sizeMismatch'
  | 'checksum'
  | 'missingEntry'
  | 'unlistedEntry'
  | 'manifest'
  | 'format'
  | 'formatVersion'
  | 'json'
  | 'lineTooLong'
  | 'schema'
  | 'reference'
  | 'duplicateId'
  | 'count';

/** A rejected backup: IMPORT_CORRUPT, or BACKUP_VERSION_UNSUPPORTED for a newer format. */
export class BackupProblem extends Error {
  readonly code: 'IMPORT_CORRUPT' | 'BACKUP_VERSION_UNSUPPORTED';

  constructor(
    readonly reason: ProblemReason,
    message: string,
    readonly entry?: string,
  ) {
    super(message);
    this.name = 'BackupProblem';
    this.code = reason === 'formatVersion' ? 'BACKUP_VERSION_UNSUPPORTED' : 'IMPORT_CORRUPT';
  }
}

const fail = (reason: ProblemReason, message: string, entry?: string): never => {
  throw new BackupProblem(reason, message, entry);
};

export interface Limits {
  /** Sum of the uncompressed entry sizes (SEC-005: 4 GB, or the quota when smaller). */
  maxTotalBytes: number;
  maxEntries: number;
  /** Longest JSON Lines line (SEC-005). */
  maxLineBytes: number;
  /** Largest single JSON document (manifest.json, collection.json). */
  maxDocumentBytes: number;
}

export const LIMITS: Readonly<Limits> = Object.freeze({
  maxTotalBytes: 4 * 1024 ** 3,
  maxEntries: 500_000,
  maxLineBytes: 16 * 1024 ** 2,
  maxDocumentBytes: 64 * 1024 ** 2,
});

export function checkEntryCount(count: number, limits: Limits = LIMITS): void {
  if (count > limits.maxEntries) fail('tooManyEntries', `The file has ${String(count)} entries`);
}

// ---------------------------------------------------------------------------------------------
// ZIP central directory (PKWARE APPNOTE 4.3)

/** Random access to the file's bytes. */
export interface ByteSource {
  readonly size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
}

export interface ZipEntry {
  name: string;
  /** 0 stored, 8 deflated. */
  method: 0 | 8;
  compressedSize: number;
  size: number;
  headerOffset: number;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const utf8 = new TextDecoder('utf-8', { fatal: true });

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
const FIXED_ENTRIES = new Set<string>(Object.values(ENTRY));

/** SEC-006: why an entry name is refused, or null when it is a name of the format. */
export function entryNameProblem(name: string): string | null {
  if (name === '') return 'empty';
  if (CONTROL.test(name)) return 'control character';
  if (name.startsWith('/')) return 'absolute path';
  if (name.includes('\\')) return 'backslash';
  if (name.split('/').some((part) => part === '..' || part === '.' || part === '')) return 'path segment';
  if (FIXED_ENTRIES.has(name)) return null;
  if (!name.startsWith(MEDIA_PREFIX)) return 'unknown entry';
  return isMediaName(name.slice(MEDIA_PREFIX.length)) ? null : 'media name';
}

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export async function readZipDirectory(source: ByteSource, limits: Limits = LIMITS): Promise<ZipEntry[]> {
  const tailLength = Math.min(source.size, 22 + 0xffff);
  const tail = await source.read(source.size - tailLength, tailLength);
  const tv = view(tail);
  let at = -1;
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (tv.getUint32(i, true) === EOCD) {
      at = i;
      break;
    }
  }
  if (at < 0) return fail('notZip', 'The file is not a ZIP archive');
  const count = tv.getUint16(at + 10, true);
  const cdSize = tv.getUint32(at + 12, true);
  const cdOffset = tv.getUint32(at + 16, true);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    return fail('zip64', 'ZIP64 archives are not backup files');
  }
  if (tv.getUint16(at + 4, true) !== 0 || tv.getUint16(at + 8, true) !== count) {
    return fail('notZip', 'Multi-part ZIP archives are not supported');
  }
  checkEntryCount(count, limits);
  if (cdOffset + cdSize > source.size) fail('notZip', 'The central directory lies outside the file');

  const cd = await source.read(cdOffset, cdSize);
  const cv = view(cd);
  const entries: ZipEntry[] = [];
  const names = new Set<string>();
  let total = 0;
  let p = 0;
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > cd.length || cv.getUint32(p, true) !== CENTRAL) fail('notZip', 'Damaged central directory');
    const flags = cv.getUint16(p + 8, true);
    const method = cv.getUint16(p + 10, true);
    const compressedSize = cv.getUint32(p + 20, true);
    const size = cv.getUint32(p + 24, true);
    const nameLength = cv.getUint16(p + 28, true);
    const extraLength = cv.getUint16(p + 30, true);
    const commentLength = cv.getUint16(p + 32, true);
    const headerOffset = cv.getUint32(p + 42, true);
    if (p + 46 + nameLength > cd.length) fail('notZip', 'Damaged central directory');
    let name: string;
    try {
      name = utf8.decode(cd.subarray(p + 46, p + 46 + nameLength));
    } catch {
      return fail('entryName', 'An entry name is not UTF-8');
    }
    p += 46 + nameLength + extraLength + commentLength;

    const problem = entryNameProblem(name);
    if (problem) fail('entryName', `Entry name refused (${problem}): ${JSON.stringify(name)}`, name);
    if (names.has(name)) fail('duplicateEntry', `Entry ${name} appears twice`, name);
    names.add(name);
    if ((flags & 1) !== 0) fail('encrypted', `Entry ${name} is encrypted`, name);
    if (method !== 0 && method !== 8) fail('method', `Entry ${name} uses compression method ${String(method)}`, name);
    if (compressedSize === 0xffffffff || size === 0xffffffff || headerOffset === 0xffffffff) {
      fail('zip64', 'ZIP64 archives are not backup files', name);
    }
    if (method === 0 && compressedSize !== size) fail('sizeMismatch', `Stored entry ${name} has two sizes`, name);
    if (headerOffset + 30 + compressedSize > source.size) fail('notZip', `Entry ${name} lies outside the file`, name);
    total += size;
    if (total > limits.maxTotalBytes) {
      fail('tooLarge', `The entries unpack to more than ${String(limits.maxTotalBytes)} bytes`, name);
    }
    entries.push({ name, method: method as 0 | 8, compressedSize, size, headerOffset });
  }
  return entries;
}

// ---------------------------------------------------------------------------------------------
// Entry streaming

const READ_SIZE = 1024 * 1024;
/** Compressed bytes per inflate step: bounds what one step can produce (≈ 1 032× at most). */
const INFLATE_STEP = 16 * 1024;

/**
 * The uncompressed bytes of an entry in chunks. Stops as soon as the output exceeds the declared
 * size (ZIP bomb) and fails when it ends at another size (SEC-005).
 */
export async function* entryBytes(source: ByteSource, entry: ZipEntry): AsyncIterable<Uint8Array> {
  const header = await source.read(entry.headerOffset, 30);
  const hv = view(header);
  if (header.length < 30 || hv.getUint32(0, true) !== LOCAL) fail('notZip', `Damaged entry ${entry.name}`, entry.name);
  const start = entry.headerOffset + 30 + hv.getUint16(26, true) + hv.getUint16(28, true);
  const end = start + entry.compressedSize;
  if (end > source.size) fail('notZip', `Entry ${entry.name} lies outside the file`, entry.name);

  let produced = 0;
  const tooBig = (): never => fail('sizeMismatch', `Entry ${entry.name} is larger than declared`, entry.name);
  if (entry.method === 0) {
    for (let at = start; at < end; at += READ_SIZE) {
      const chunk = await source.read(at, Math.min(READ_SIZE, end - at));
      produced += chunk.length;
      yield chunk;
    }
  } else {
    let pending: Uint8Array[] = [];
    const state = { finished: false };
    const inflater = new Inflate((chunk, final) => {
      produced += chunk.length;
      if (produced > entry.size) tooBig();
      if (chunk.length > 0) pending.push(chunk);
      if (final) state.finished = true;
    });
    for (let at = start; at < end; at += READ_SIZE) {
      const block = await source.read(at, Math.min(READ_SIZE, end - at));
      for (let i = 0; i < block.length; i += INFLATE_STEP) {
        const last = at + i + INFLATE_STEP >= end;
        try {
          inflater.push(block.subarray(i, i + INFLATE_STEP), last);
        } catch (error) {
          if (error instanceof BackupProblem) throw error;
          fail('notZip', `Entry ${entry.name} does not inflate`, entry.name);
        }
        if (pending.length > 0) {
          const out = pending;
          pending = [];
          yield* out;
        }
      }
    }
    if (entry.compressedSize === 0) inflater.push(new Uint8Array(0), true);
    if (!state.finished) fail('notZip', `Entry ${entry.name} is truncated`, entry.name);
  }
  if (produced !== entry.size) fail('sizeMismatch', `Entry ${entry.name} has another size than declared`, entry.name);
}

async function readWhole(source: ByteSource, entry: ZipEntry, max: number): Promise<Uint8Array> {
  if (entry.size > max) fail('tooLarge', `Entry ${entry.name} is larger than ${String(max)} bytes`, entry.name);
  const out = new Uint8Array(entry.size);
  let at = 0;
  for await (const chunk of entryBytes(source, entry)) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

function parseJson(bytes: Uint8Array, reason: ProblemReason, entry: string): unknown {
  try {
    return JSON.parse(utf8.decode(bytes));
  } catch {
    return fail(reason, `${entry} is not valid UTF-8 JSON`, entry);
  }
}

/** Splits a byte stream into JSON Lines records, refusing lines over the limit (SEC-005). */
export function createLineReader(entry: string, maxLineBytes: number) {
  let parts: Uint8Array[] = [];
  let length = 0;
  let line = 0;
  const finish = (out: unknown[]): void => {
    line += 1;
    if (length === 0 && parts.length === 0) return;
    const bytes = new Uint8Array(length);
    let at = 0;
    for (const part of parts) {
      bytes.set(part, at);
      at += part.length;
    }
    parts = [];
    length = 0;
    try {
      out.push(JSON.parse(utf8.decode(bytes)));
    } catch {
      fail('json', `${entry} line ${String(line)} is not valid JSON`, entry);
    }
  };
  const add = (part: Uint8Array): void => {
    length += part.length;
    if (length > maxLineBytes) fail('lineTooLong', `${entry} line ${String(line + 1)} is too long`, entry);
    if (part.length > 0) parts.push(part);
  };
  return {
    push(chunk: Uint8Array): unknown[] {
      const out: unknown[] = [];
      let from = 0;
      for (let i = chunk.indexOf(10); i >= 0; i = chunk.indexOf(10, from)) {
        add(chunk.subarray(from, i));
        finish(out);
        from = i + 1;
      }
      add(chunk.slice(from));
      return out;
    },
    end(): unknown[] {
      const out: unknown[] = [];
      if (length > 0) finish(out);
      return out;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// JSON Schema (the subset docs/backup-format/ uses), interpreted without generating code.
// Keywords: $ref, type, const, enum, minimum, maximum, exclusiveMinimum, exclusiveMaximum,
// minLength, pattern, items, prefixItems, minItems, maxItems, required, properties,
// additionalProperties, propertyNames, anyOf, not, if/then/else. Annotations are ignored.
// tests/integration/restore/validate.test.ts checks it against Ajv on the format's schemas.

/** Keywords the interpreter applies or may ignore (annotations); a test keeps the schemas inside it. */
export const SCHEMA_KEYWORDS: readonly string[] = [
  '$schema',
  '$id',
  '$defs',
  'title',
  'description',
  '$ref',
  'type',
  'const',
  'enum',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'minLength',
  'pattern',
  'items',
  'prefixItems',
  'minItems',
  'maxItems',
  'required',
  'properties',
  'additionalProperties',
  'propertyNames',
  'anyOf',
  'not',
  'if',
  'then',
  'else',
];

type Schema = boolean | { [keyword: string]: unknown };
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function typeMatches(type: string, value: unknown): boolean {
  switch (type) {
    case 'object':
      return isObject(value);
    case 'array':
      return Array.isArray(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'null':
      return value === null;
    default:
      return typeof value === type;
  }
}

function equal(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function codePoints(value: string): number {
  let count = 0;
  for (let i = 0; i < value.length; i += 1) {
    const unit = value.charCodeAt(i);
    // A high surrogate followed by a low one is one code point.
    if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < value.length) i += 1;
    count += 1;
  }
  return count;
}

const patterns = new Map<string, RegExp>();
function pattern(source: string): RegExp {
  let re = patterns.get(source);
  if (!re) {
    re = new RegExp(source, 'u');
    patterns.set(source, re);
  }
  return re;
}

/** The first schema violation as "path: problem", or null. */
export function schemaError(schema: Schema, value: unknown, root: Schema = schema, path = ''): string | null {
  if (schema === true) return null;
  if (schema === false) return `${path || '/'}: not allowed`;
  const s = schema;
  const at = path || '/';
  if (typeof s.$ref === 'string') {
    const target = s.$ref
      .replace(/^#\//, '')
      .split('/')
      .reduce<unknown>((node, key) => (isObject(node) ? node[key] : undefined), root);
    if (target === undefined) return `${at}: unresolved $ref ${s.$ref}`;
    const inner = schemaError(target as Schema, value, root, path);
    if (inner) return inner;
  }
  if (s.type !== undefined) {
    const types = Array.isArray(s.type) ? (s.type as string[]) : [s.type as string];
    if (!types.some((t) => typeMatches(t, value))) return `${at}: expected ${types.join(' or ')}`;
  }
  if ('const' in s && !equal(s.const, value)) return `${at}: expected ${JSON.stringify(s.const)}`;
  if (Array.isArray(s.enum) && !s.enum.some((e) => equal(e, value))) return `${at}: not one of the allowed values`;
  if (typeof value === 'number') {
    if (typeof s.minimum === 'number' && value < s.minimum) return `${at}: below ${String(s.minimum)}`;
    if (typeof s.maximum === 'number' && value > s.maximum) return `${at}: above ${String(s.maximum)}`;
    if (typeof s.exclusiveMinimum === 'number' && value <= s.exclusiveMinimum) {
      return `${at}: not above ${String(s.exclusiveMinimum)}`;
    }
    if (typeof s.exclusiveMaximum === 'number' && value >= s.exclusiveMaximum) {
      return `${at}: not below ${String(s.exclusiveMaximum)}`;
    }
  }
  if (typeof value === 'string') {
    if (typeof s.minLength === 'number' && codePoints(value) < s.minLength) return `${at}: too short`;
    if (typeof s.pattern === 'string' && !pattern(s.pattern).test(value)) return `${at}: does not match the pattern`;
  }
  if (Array.isArray(value)) {
    if (typeof s.minItems === 'number' && value.length < s.minItems) return `${at}: too few items`;
    if (typeof s.maxItems === 'number' && value.length > s.maxItems) return `${at}: too many items`;
    const prefix = Array.isArray(s.prefixItems) ? (s.prefixItems as Schema[]) : [];
    for (let i = 0; i < value.length; i += 1) {
      const item = i < prefix.length ? prefix[i] : (s.items as Schema | undefined);
      if (item === undefined) continue;
      const inner = schemaError(item, value[i], root, `${path}/${String(i)}`);
      if (inner) return inner;
    }
  }
  if (isObject(value)) {
    for (const key of Array.isArray(s.required) ? (s.required as string[]) : []) {
      if (!(key in value)) return `${at}: missing ${key}`;
    }
    const props = isObject(s.properties) ? (s.properties as Record<string, Schema>) : {};
    for (const [key, item] of Object.entries(value)) {
      const known = Object.hasOwn(props, key) ? props[key] : undefined;
      if (s.propertyNames !== undefined) {
        const inner = schemaError(s.propertyNames as Schema, key, root, `${path}/${key}`);
        if (inner) return inner;
      }
      const next = known ?? (s.additionalProperties as Schema | undefined);
      if (next === undefined) continue;
      const inner = schemaError(next, item, root, `${path}/${key}`);
      if (inner) return inner;
    }
  }
  if (Array.isArray(s.anyOf) && !(s.anyOf as Schema[]).some((alt) => schemaError(alt, value, root, path) === null)) {
    return `${at}: matches none of the alternatives`;
  }
  if (s.not !== undefined && schemaError(s.not as Schema, value, root, path) === null) return `${at}: not allowed`;
  if (s.if !== undefined) {
    const branch = schemaError(s.if as Schema, value, root, path) === null ? s.then : s.else;
    if (branch !== undefined) {
      const inner = schemaError(branch as Schema, value, root, path);
      if (inner) return inner;
    }
  }
  return null;
}

export const SCHEMAS = {
  manifest: manifestSchema as Schema,
  collection: collectionSchema as Schema,
  notes: noteSchema as Schema,
  cards: cardSchema as Schema,
  revlog: revlogSchema as Schema,
} as const;

// ---------------------------------------------------------------------------------------------
// Manifest and collection.json

export type RecordStore = (typeof LINE_ENTRIES)[number][0];
export type BackupRecord = Record<string, Json>;

export interface BackupCollection {
  config: BackupRecord;
  settings: BackupRecord;
  decks: BackupRecord[];
  presets: BackupRecord[];
  notetypes: BackupRecord[];
}

export interface BackupDirectory {
  manifest: Manifest;
  entries: Map<string, ZipEntry>;
  /** Media entry names in file order. */
  media: string[];
}

function checkManifest(value: unknown): Manifest {
  if (!isObject(value)) return fail('manifest', 'manifest.json is not an object', ENTRY.manifest);
  if (value.format !== FORMAT) return fail('format', 'The file is not a Recall backup', ENTRY.manifest);
  const version = value.formatVersion;
  if (typeof version === 'number' && Number.isInteger(version) && version > FORMAT_VERSION) {
    fail('formatVersion', `Backup format version ${String(version)} is newer than this app supports`, ENTRY.manifest);
  }
  const problem = schemaError(SCHEMAS.manifest, value);
  if (problem) fail('manifest', `manifest.json: ${problem}`, ENTRY.manifest);
  if (value.scope !== 'collection') fail('manifest', 'Only whole-collection backups can be restored', ENTRY.manifest);
  return value as unknown as Manifest;
}

/** Reads and checks the directory and the manifest (BR-065 container rules). */
export async function readBackupDirectory(source: ByteSource, limits: Limits = LIMITS): Promise<BackupDirectory> {
  const list = await readZipDirectory(source, limits);
  const entries = new Map(list.map((e) => [e.name, e] as const));
  const manifestEntry = entries.get(ENTRY.manifest);
  if (!manifestEntry) return fail('manifest', 'The file has no manifest.json', ENTRY.manifest);
  const manifest = checkManifest(
    parseJson(await readWhole(source, manifestEntry, limits.maxDocumentBytes), 'manifest', ENTRY.manifest),
  );

  for (const name of [ENTRY.collection, ...LINE_ENTRIES.map(([, n]) => n)]) {
    if (!Object.hasOwn(manifest.files, name)) fail('missingEntry', `The manifest does not list ${name}`, name);
  }
  for (const [name, info] of Object.entries(manifest.files)) {
    const entry = entries.get(name);
    if (!entry) fail('missingEntry', `The file has no entry ${name}`, name);
    else if (entry.size !== info.size) fail('sizeMismatch', `Entry ${name} has another size than listed`, name);
  }
  const media: string[] = [];
  for (const entry of list) {
    if (entry.name === ENTRY.manifest) continue;
    if (!Object.hasOwn(manifest.files, entry.name))
      fail('unlistedEntry', `Entry ${entry.name} is not listed`, entry.name);
    if (entry.name.startsWith(MEDIA_PREFIX)) media.push(entry.name);
  }
  if (media.length !== manifest.counts.media) fail('count', 'The media count differs from the manifest');
  if (!manifest.includesMedia && media.length > 0) fail('manifest', 'Media in a backup without media');
  return { manifest, entries, media };
}

function ids(records: readonly BackupRecord[], what: string): Set<number> {
  const out = new Set<number>();
  for (const r of records) {
    const id = r.id as number;
    if (out.has(id)) fail('duplicateId', `Two ${what} have id ${String(id)}`, ENTRY.collection);
    out.add(id);
  }
  return out;
}

export interface References {
  decks: Set<number>;
  presets: Set<number>;
  notetypes: Set<number>;
  notes: Set<number>;
  cards: Set<number>;
  revlog: Set<number>;
}

function checkCollection(value: unknown): { collection: BackupCollection; refs: References } {
  const problem = schemaError(SCHEMAS.collection, value);
  if (problem) fail('schema', `collection.json: ${problem}`, ENTRY.collection);
  const collection = value as BackupCollection;
  const refs: References = {
    decks: ids(collection.decks, 'decks'),
    presets: ids(collection.presets, 'presets'),
    notetypes: ids(collection.notetypes, 'note types'),
    notes: new Set(),
    cards: new Set(),
    revlog: new Set(),
  };
  for (const deck of collection.decks) {
    if (deck.dyn === 0 && !refs.presets.has(deck.conf as number)) {
      fail('reference', `Deck ${JSON.stringify(deck.id)} uses a missing preset`, ENTRY.collection);
    }
  }
  return { collection, refs };
}

export async function readCollection(
  source: ByteSource,
  directory: BackupDirectory,
  hasher: () => Hasher,
  limits: Limits = LIMITS,
): Promise<{ collection: BackupCollection; refs: References }> {
  const entry = directory.entries.get(ENTRY.collection);
  if (!entry) return fail('missingEntry', 'The file has no collection.json', ENTRY.collection);
  const bytes = await readWhole(source, entry, limits.maxDocumentBytes);
  const hash = hasher();
  hash.update(bytes);
  if ((await hash.digest()) !== directory.manifest.files[ENTRY.collection]?.sha256) {
    fail('checksum', 'collection.json does not match its checksum', ENTRY.collection);
  }
  return checkCollection(parseJson(bytes, 'json', ENTRY.collection));
}

// ---------------------------------------------------------------------------------------------
// Records and media

export interface ScanSink {
  /** Checked records of one store, at most `chunkSize` at a time, in file order. */
  records?(store: RecordStore, records: BackupRecord[]): Promise<void>;
  /** One media file, whole (its checksum already verified). */
  media?(name: string, bytes: Uint8Array): Promise<void>;
  /** After every chunk and file: progress and cancel. */
  checkpoint?(done: number): Promise<void> | void;
}

function checkReference(store: RecordStore, record: BackupRecord, refs: References, entry: string): void {
  const id = record.id as number;
  if (refs[store].has(id)) fail('duplicateId', `Two records of ${entry} have id ${String(id)}`, entry);
  refs[store].add(id);
  if (store === 'notes' && !refs.notetypes.has(record.mid as number)) {
    fail('reference', `Note ${String(id)} uses a missing note type`, entry);
  }
  if (store === 'cards') {
    if (!refs.notes.has(record.nid as number)) fail('reference', `Card ${String(id)} belongs to a missing note`, entry);
    if (!refs.decks.has(record.did as number)) fail('reference', `Card ${String(id)} is in a missing deck`, entry);
    const odid = record.odid as number;
    if (odid !== 0 && !refs.decks.has(odid)) fail('reference', `Card ${String(id)} has a missing home deck`, entry);
  }
}

/**
 * Streams the JSON Lines entries and the media files: verifies size and SHA-256 of every entry,
 * the line limit, the schema of every record, ids and references, and the record counts of the
 * manifest. Records and media go to `sink` as they are checked. Without a hasher (`null`) the
 * checksums are not verified: for a second pass over a file whose first pass verified them (#64).
 */
export async function scanBackup(
  source: ByteSource,
  directory: BackupDirectory,
  refs: References,
  deps: { hasher: (() => Hasher) | null; chunkSize: number; limits?: Limits },
  sink: ScanSink = {},
): Promise<void> {
  const limits = deps.limits ?? LIMITS;
  let done = 0;
  const verify = async (name: string, hash: Hasher | null): Promise<void> => {
    if (hash && (await hash.digest()) !== directory.manifest.files[name]?.sha256) {
      fail('checksum', `${name} does not match its checksum`, name);
    }
  };

  for (const [store, name] of LINE_ENTRIES) {
    const entry = directory.entries.get(name);
    if (!entry) return fail('missingEntry', `The file has no entry ${name}`, name);
    const hash = deps.hasher?.() ?? null;
    const lines = createLineReader(name, limits.maxLineBytes);
    let batch: BackupRecord[] = [];
    let count = 0;
    const take = async (records: unknown[]): Promise<void> => {
      for (const record of records) {
        const problem = schemaError(SCHEMAS[store], record);
        if (problem) fail('schema', `${name} line ${String(count + 1)}: ${problem}`, name);
        checkReference(store, record as BackupRecord, refs, name);
        batch.push(record as BackupRecord);
        count += 1;
        if (batch.length >= deps.chunkSize) {
          const full = batch;
          batch = [];
          await sink.records?.(store, full);
          done += full.length;
          await sink.checkpoint?.(done);
        }
      }
    };
    for await (const chunk of entryBytes(source, entry)) {
      hash?.update(chunk);
      await take(lines.push(chunk));
    }
    await take(lines.end());
    await verify(name, hash);
    if (batch.length > 0) {
      await sink.records?.(store, batch);
      done += batch.length;
    }
    if (count !== directory.manifest.counts[store]) fail('count', `${name} has another record count than listed`, name);
    await sink.checkpoint?.(done);
  }

  for (const name of directory.media) {
    const entry = directory.entries.get(name);
    if (!entry) return fail('missingEntry', `The file has no entry ${name}`, name);
    const hash = deps.hasher?.() ?? null;
    const bytes = sink.media ? new Uint8Array(entry.size) : null;
    let at = 0;
    for await (const chunk of entryBytes(source, entry)) {
      hash?.update(chunk);
      bytes?.set(chunk, at);
      at += chunk.length;
    }
    await verify(name, hash);
    if (bytes) await sink.media?.(name.slice(MEDIA_PREFIX.length), bytes);
    done += 1;
    await sink.checkpoint?.(done);
  }
}

/** The number of checkpoints units (records and media files) a scan reports in total. */
export function scanTotal(manifest: Manifest): number {
  const { notes, cards, revlog, media } = manifest.counts;
  return notes + cards + revlog + media;
}
