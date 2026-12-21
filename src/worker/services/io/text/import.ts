// CSV/TSV import (FR-022, FR-017, FR-018, WF-07, BR-060…BR-062): parse and hash before the
// transaction, then write every note and card in one readwrite transaction, in chunks of
// BULK_CHUNK rows with progress and cancel between them. Cancel aborts the transaction, so
// nothing of the file remains (TC-046).
import { defaultMapping, mapRow, type ColumnMapping, type MappedRow } from '../../../../domain/csv/mapping';
import { searchText, sortField, stripHtml } from '../../../../domain/model/derive';
import type { Card, CollectionConfig, Deck, Note, Notetype } from '../../../../domain/model/types';
import { generateCards } from '../../../../domain/template/generate';
import { RecallError } from '../../../../shared/errors';
import type { MethodContext } from '../../../rpc/types';
import { createReader, createRepo, type Repo } from '../../../store/repo';
import { BULK_CHUNK, runCommand } from '../../../store/tx';
import { collectionDb, deriveFields, deviceEnv, newNoteGuid, type CollectionEnv } from '../../collection';
import { clearUndo } from '../../undo';
import { deckNameKey, parseDeckName } from '../../decks';
import { importOptions, isFile, isRecord, type DuplicatePolicy, type TextImportOptions } from './options';
import { prefixRows, readAllRows, readPrefix, type TextPrefix } from './read';
import { mediaReferences } from './media';

export const PREPARE_PHASE = 'import.prepare';
export const WRITE_PHASE = 'import.write';
const PREVIEW_ROWS = 10;
// `undo`: an import clears the undo stack (spec §11.3, IU-025).
const STORES = ['meta', 'decks', 'notes', 'cards', 'media', 'undo'];
const DEFAULT_PRESET_ID = 1;
/** Stands for the row's deck in generated cards until the deck exists (inside the transaction). */
const ROW_DECK = -1;

export type SkipReason =
  | 'columnCount'
  | 'emptyFirstField'
  | 'tooManyFields'
  | 'unknownNotetype'
  | 'invalidDeck'
  | 'duplicate'
  | 'notetypeMismatch'
  | 'noCards';

export interface SkippedRow {
  line: number;
  reason: SkipReason;
  expected?: number;
  actual?: number;
}

export type TextWarning =
  | { line: number; code: 'headerUnknown' | 'headerValue'; header: string }
  | { code: 'encoding'; encoding: 'windows-1252' }
  | { code: 'noRows' };

export interface TextInspectResult {
  kind: 'text';
  fileName: string;
  encoding: TextPrefix['encoding'];
  bom: boolean;
  separator: TextPrefix['separator'];
  html: boolean;
  detectedHeaders: TextPrefix['block']['headers'];
  /** Columns of the first row; the preselected mapping expects this many. */
  columns: number;
  mapping: ColumnMapping;
  /** Note type and deck preselected by `#notetype:` / `#deck:`, if they exist. */
  notetypeId?: number;
  deckId?: number;
  preview: string[][];
  /** Rows inside the first 64 kB. */
  counts: { rows: number };
  truncated: boolean;
  warnings: TextWarning[];
}

export interface TextImportReport {
  kind: 'text';
  counts: {
    rows: number;
    added: number;
    updated: number;
    /** Added under the "import as duplicate" policy although a duplicate existed (included in added). */
    duplicates: number;
    skipped: number;
    cards: number;
    decksCreated: number;
  };
  skipped: SkippedRow[];
  /** Media files referenced by imported notes that are not in the collection (FR-017). */
  missingMedia: string[];
  warnings: TextWarning[];
}

function warningsOf(prefix: TextPrefix): TextWarning[] {
  const warnings: TextWarning[] = [...prefix.block.warnings];
  if (prefix.encoding === 'windows-1252') warnings.push({ code: 'encoding', encoding: 'windows-1252' });
  return warnings;
}

function byName<T extends { name: string }>(items: readonly T[], name: string): T | undefined {
  return (
    items.find((item) => item.name === name) ?? items.find((item) => item.name.toLowerCase() === name.toLowerCase())
  );
}

/** API-018 for text files. */
export async function inspectText(params: Record<string, unknown>, ctx: MethodContext): Promise<TextInspectResult> {
  const file = params.file;
  if (!isFile(file)) throw new RecallError('VALIDATION', 'file is required', { field: 'file' });
  const prefix = await readPrefix(file);
  const rows = prefixRows(prefix);
  const columns = rows[0]?.fields.length ?? 0;
  const { headers } = prefix.block;
  const warnings = warningsOf(prefix);
  if (rows.length === 0) warnings.push({ code: 'noRows' });
  const reader = createReader(await collectionDb(ctx.services));
  const notetype =
    headers.notetype === undefined ? undefined : byName(await reader.getAll('notetypes'), headers.notetype);
  const deck =
    headers.deck === undefined
      ? undefined
      : (await reader.getAllFromIndex('decks', 'nameKey', deckNameKey(headers.deck)))[0];
  return {
    kind: 'text',
    fileName: file.name ?? '',
    encoding: prefix.encoding,
    bom: prefix.bom,
    separator: prefix.separator,
    html: headers.html ?? false,
    detectedHeaders: headers,
    columns,
    mapping: defaultMapping(headers, Math.max(columns, 1)),
    ...(notetype ? { notetypeId: notetype.id } : {}),
    ...(deck ? { deckId: deck.id } : {}),
    preview: rows.slice(0, PREVIEW_ROWS).map((row) => row.fields),
    counts: { rows: rows.length },
    truncated: prefix.truncated,
    warnings,
  };
}

/** A row ready for the transaction: mapped, with its note type, derived fields and guid. */
interface PreparedRow {
  row: MappedRow;
  notetype: Notetype;
  /** The note's fields in note-type order (unmapped ones empty). */
  fields: string[];
  /** Field positions the file sets (the others are kept on update). */
  mapped: boolean[];
  derived: { sfld: string | number; csum: number; searchText: string };
  strippedFirst: string;
  guid: string;
  media: string[];
}

type Prepared = PreparedRow | SkippedRow;

interface ImportPlan {
  options: TextImportOptions;
  mapping: ColumnMapping;
  extraTags: string[];
  /** Deck for rows without a deck column value: an id, or a name to find or create. */
  defaultDeck: { id: number } | { name: string };
  total: number;
}

function prepareRow(
  row: MappedRow,
  mapping: ColumnMapping,
  notetypeFor: (name: string | null) => Notetype | undefined,
): Omit<PreparedRow, 'derived' | 'guid'> | SkippedRow {
  const notetype = notetypeFor(row.notetype);
  if (!notetype) return { line: row.line, reason: 'unknownNotetype' };
  const count = notetype.flds.length;
  if (row.fields.slice(count).some((value) => value.trim() !== '')) return { line: row.line, reason: 'tooManyFields' };
  const fields = Array.from({ length: count }, (_, i) => row.fields[i] ?? '');
  const strippedFirst = stripHtml(fields[0] ?? '');
  if (strippedFirst === '') return { line: row.line, reason: 'emptyFirstField' };
  const mapped = Array.from({ length: count }, (_, i) => (mapping.fields[i] ?? null) !== null);
  return { row, notetype, fields, mapped, strippedFirst, media: fields.flatMap(mediaReferences) };
}

/** Before the transaction: parse, map, hash (§8.4.3 rule 2) — in chunks, with progress and cancel. */
async function prepare(
  file: Blob,
  options: TextImportOptions,
  ctx: MethodContext,
): Promise<{ plan: ImportPlan; prepared: Prepared[]; warnings: TextWarning[] }> {
  const prefix = await readPrefix(file, options.separator);
  const { headers } = prefix.block;
  const reader = createReader(await collectionDb(ctx.services));
  const config = (await reader.get('meta', 'config'))?.value as CollectionConfig | undefined;
  if (!config) throw new RecallError('INTERNAL', 'The collection is not open');
  const notetypes = await reader.getAll('notetypes');
  const decks = await reader.getAll('decks');

  if (options.notetypeId !== undefined && !notetypes.some((nt) => nt.id === options.notetypeId)) {
    throw new RecallError('VALIDATION', 'options.notetypeId does not exist', { field: 'options.notetypeId' });
  }
  if (options.deckId !== undefined && !decks.some((d) => d.id === options.deckId && d.dyn === 0)) {
    throw new RecallError('VALIDATION', 'options.deckId is not a normal deck', { field: 'options.deckId' });
  }
  const fixedNotetype =
    options.notetypeId !== undefined
      ? notetypes.find((nt) => nt.id === options.notetypeId)
      : headers.notetype !== undefined
        ? byName(notetypes, headers.notetype)
        : (notetypes.find((nt) => nt.id === config.curModel) ?? notetypes[0]);
  const notetypeFor = (name: string | null) => {
    if (name === null) return fixedNotetype;
    return notetypes.find((nt) => String(nt.id) === name) ?? byName(notetypes, name);
  };

  const rows = await readAllRows(file, prefix, ctx);
  const mapping = options.mapping ?? defaultMapping(headers, Math.max(rows[0]?.fields.length ?? 1, 1));
  const html = options.html ?? headers.html ?? false;
  const plan: ImportPlan = {
    options,
    mapping,
    extraTags: [...(headers.tags ?? []), ...options.tags],
    defaultDeck:
      options.deckId !== undefined
        ? { id: options.deckId }
        : headers.deck !== undefined
          ? { name: headers.deck }
          : { id: config.curDeck },
    total: rows.length,
  };

  const prepared: Prepared[] = [];
  for (let start = 0; start < rows.length; start += BULK_CHUNK) {
    const chunk = rows.slice(start, start + BULK_CHUNK).map((textRow): Promise<Prepared> => {
      const mappedRow = mapRow(textRow, mapping, { html });
      if (!mappedRow.ok) {
        const { line, reason, expected, actual } = mappedRow;
        return Promise.resolve({ line, reason, expected, actual });
      }
      const row = prepareRow(mappedRow.row, mapping, notetypeFor);
      if ('reason' in row) return Promise.resolve(row);
      return deriveFields(row.fields, row.notetype).then((derived) => ({ ...row, derived, guid: newNoteGuid() }));
    });
    prepared.push(...(await Promise.all(chunk)));
    ctx.progress({ phase: PREPARE_PHASE, done: Math.min(start + BULK_CHUNK, rows.length), total: rows.length });
    ctx.throwIfCancelled();
  }
  return { plan, prepared, warnings: warningsOf(prefix) };
}

function newDeck(id: number, name: string): Deck {
  return {
    id,
    name,
    nameKey: deckNameKey(name),
    desc: '',
    mod: 0,
    dyn: 0,
    conf: DEFAULT_PRESET_ID,
    collapsed: false,
    browserCollapsed: false,
    newToday: [0, 0],
    revToday: [0, 0],
    lrnToday: [0, 0],
    timeToday: [0, 0],
    extendNew: 0,
    extendRev: 0,
  };
}

function newCard(id: number, nid: number, ord: number, did: number, due: number): Card {
  return {
    id,
    nid,
    did,
    ord,
    mod: 0,
    type: 0,
    queue: 0,
    due,
    ivl: 0,
    factor: 0,
    reps: 0,
    lapses: 0,
    left: 0,
    odue: 0,
    odid: 0,
    flags: 0,
  };
}

const mergeTags = (...lists: string[][]) => {
  const seen = new Set<string>();
  return lists.flat().filter((tag) => {
    const key = tag.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** The writing half: runs inside the command transaction and awaits only its requests. */
class Writer {
  private readonly decksByKey = new Map<string, Deck>();
  /** Media references of the notes written (FR-017 missing media). */
  readonly media: string[] = [];
  /** Notes written by this import, for duplicates within the file: `${mid}:${csum}` → ids. */
  private readonly written = new Map<string, number[]>();
  private readonly notes = new Map<number, Note>();
  private nextNoteId = 0;
  private nextCardId = 0;
  private nextDeckId = 0;
  position = 0;
  /** Puts of the current chunk: issued without waiting, awaited together at its end (#65). */
  private pending: Promise<unknown>[] = [];
  readonly report: TextImportReport;

  constructor(
    private readonly repo: Repo,
    private readonly plan: ImportPlan,
    private readonly nowMs: number,
    warnings: TextWarning[],
  ) {
    this.report = {
      kind: 'text',
      counts: { rows: plan.total, added: 0, updated: 0, duplicates: 0, skipped: 0, cards: 0, decksCreated: 0 },
      skipped: [],
      missingMedia: [],
      warnings,
    };
  }

  async start(config: CollectionConfig): Promise<void> {
    for (const deck of await this.repo.getAll('decks')) {
      this.decksByKey.set(deck.nameKey, deck);
    }
    [this.nextNoteId = this.nowMs] = await this.repo.nextIds('notes', this.nowMs);
    [this.nextCardId = this.nowMs] = await this.repo.nextIds('cards', this.nowMs);
    [this.nextDeckId = this.nowMs] = await this.repo.nextIds('decks', this.nowMs);
    this.position = config.nextPos;
  }

  skip(row: SkippedRow): void {
    this.report.skipped.push(row);
    this.report.counts.skipped += 1;
  }

  /** A deck id for a name, creating it and its parents as Anki does; null if it cannot hold cards. */
  private async deckNamed(input: string): Promise<number | null> {
    let name: string;
    try {
      name = parseDeckName(input);
    } catch {
      return null;
    }
    const levels = name.split('::');
    let id: number | null = null;
    for (let depth = 1; depth <= levels.length; depth += 1) {
      const path = levels.slice(0, depth).join('::');
      const existing = this.decksByKey.get(deckNameKey(path));
      if (existing?.dyn === 1) return null;
      if (existing) {
        id = existing.id;
        continue;
      }
      const deck = await this.repo.save('decks', newDeck(this.nextDeckId++, path), this.nowMs);
      this.decksByKey.set(deck.nameKey, deck);
      this.report.counts.decksCreated += 1;
      id = deck.id;
    }
    return id;
  }

  private async deckFor(row: MappedRow): Promise<number | null> {
    if (row.deck !== null) return this.deckNamed(row.deck);
    const fallback = this.plan.defaultDeck;
    return 'id' in fallback ? fallback.id : this.deckNamed(fallback.name);
  }

  async writeChunk(rows: Prepared[]): Promise<void> {
    // Index lookups of the whole chunk at once: by guid and by [mid, csum] (BR-061).
    const lookups = await Promise.all(
      rows.map((row) =>
        'reason' in row
          ? Promise.resolve(null)
          : Promise.all([
              row.row.guid === null
                ? Promise.resolve<Note[]>([])
                : this.repo.getAllFromIndex('notes', 'guid', row.row.guid),
              this.repo.getAllFromIndex('notes', 'dup', [row.notetype.id, row.derived.csum]),
            ]),
      ),
    );
    for (const [i, row] of rows.entries()) {
      const found = lookups[i];
      if ('reason' in row || !found) {
        this.skip(row as SkippedRow);
        continue;
      }
      await this.writeRow(row, found[0][0], found[1]);
    }
    const pending = this.pending;
    this.pending = [];
    await Promise.all(pending);
  }

  /**
   * Starts a put and returns at once (§8.4.3 rule 4: a request batch per chunk). Requests of one
   * transaction run in order, so later reads see it; a failed one aborts the transaction.
   */
  private issue(request: Promise<unknown>): void {
    // Handled here too: if the transaction aborts before writeChunk awaits the batch, the other
    // requests reject without anyone listening.
    request.catch(() => undefined);
    this.pending.push(request);
  }

  private latest(note: Note): Note {
    return this.notes.get(note.id) ?? note;
  }

  private duplicateOf(row: PreparedRow, stored: Note[]): Note | undefined {
    const key = `${String(row.notetype.id)}:${String(row.derived.csum)}`;
    const candidates = [...stored, ...(this.written.get(key) ?? []).flatMap((id) => this.notes.get(id) ?? [])];
    return candidates
      .map((note) => this.latest(note))
      .find((note) => note.mid === row.notetype.id && stripHtml(note.fields[0] ?? '') === row.strippedFirst);
  }

  private async writeRow(row: PreparedRow, byGuid: Note | undefined, sameChecksum: Note[]): Promise<void> {
    const policy: DuplicatePolicy = this.plan.options.duplicates;
    const line = row.row.line;
    const deckId = await this.deckFor(row.row);
    if (deckId === null) {
      this.skip({ line, reason: 'invalidDeck' });
      return;
    }
    const existing = byGuid ? this.latest(byGuid) : this.duplicateOf(row, sameChecksum);
    if (existing) {
      if (policy === 'skip') {
        this.skip({ line, reason: 'duplicate' });
        return;
      }
      if (policy === 'update') {
        if (existing.mid !== row.notetype.id) {
          this.skip({ line, reason: 'notetypeMismatch' });
          return;
        }
        await this.update(row, existing, deckId);
        return;
      }
    }
    if (this.add(row, deckId)) {
      this.media.push(...row.media);
      if (existing) this.report.counts.duplicates += 1;
    }
  }

  private remember(note: Note): void {
    this.notes.set(note.id, note);
    const key = `${String(note.mid)}:${String(note.csum)}`;
    const ids = this.written.get(key) ?? [];
    if (!ids.includes(note.id)) this.written.set(key, [...ids, note.id]);
  }

  private writeCards(nid: number, cards: Array<{ ord: number; did: number }>, deckId: number): void {
    if (cards.length === 0) return;
    const due = this.position++;
    for (const { ord, did } of cards) {
      this.issue(
        this.repo.save('cards', newCard(this.nextCardId++, nid, ord, did === ROW_DECK ? deckId : did, due), this.nowMs),
      );
      this.report.counts.cards += 1;
    }
  }

  private add(row: PreparedRow, deckId: number): boolean {
    const generated = generateCards(row.notetype, row.fields, ROW_DECK);
    if (generated.error !== undefined || generated.cards.length === 0) {
      this.skip({ line: row.row.line, reason: 'noCards' });
      return false;
    }
    const note: Note = {
      id: this.nextNoteId++,
      guid: row.guid,
      mid: row.notetype.id,
      mod: 0,
      tags: mergeTags(row.row.tags, this.plan.extraTags),
      fields: row.fields,
      ...row.derived,
    };
    // The in-memory copy needs no `mod`: it only decides duplicates and is saved again on update.
    this.issue(this.repo.save('notes', note, this.nowMs));
    this.remember(note);
    this.writeCards(note.id, generated.cards, deckId);
    this.report.counts.added += 1;
    return true;
  }

  private async update(row: PreparedRow, existing: Note, deckId: number): Promise<void> {
    const fields = row.fields.map((value, i) => (row.mapped[i] ? value : (existing.fields[i] ?? '')));
    const tags =
      this.plan.mapping.tags === null
        ? mergeTags(existing.tags, this.plan.extraTags)
        : mergeTags(row.row.tags, this.plan.extraTags);
    const note: Note = {
      ...existing,
      fields,
      tags,
      sfld: sortField(fields, row.notetype.sortf),
      csum: row.derived.csum,
      searchText: searchText(fields),
    };
    this.issue(this.repo.save('notes', note, this.nowMs));
    this.remember(note);
    const have = new Set((await this.repo.getAllFromIndex('cards', 'nid', existing.id)).map((card) => card.ord));
    const generated = generateCards(row.notetype, fields, ROW_DECK);
    this.writeCards(
      note.id,
      generated.cards.filter((card) => !have.has(card.ord)),
      deckId,
    );
    this.media.push(...row.media);
    this.report.counts.updated += 1;
  }
}

/** API-019 for text files. */
export async function importText(
  params: Record<string, unknown>,
  ctx: MethodContext,
  env: Pick<CollectionEnv, 'now'> = deviceEnv,
): Promise<TextImportReport> {
  const file = params.file;
  if (!isFile(file)) throw new RecallError('VALIDATION', 'file is required', { field: 'file' });
  if (!isRecord(params.options ?? {}))
    throw new RecallError('VALIDATION', 'options must be an object', { field: 'options' });
  const options = importOptions(params.options);
  const { plan, prepared, warnings } = await prepare(file, options, ctx);
  const nowMs = env.now();
  const db = await collectionDb(ctx.services);
  ctx.throwIfCancelled();
  return runCommand(db, STORES, ctx.services.lock, async (tx) => {
    const repo = createRepo(tx);
    const configRecord = await repo.get('meta', 'config');
    const config = configRecord?.value as CollectionConfig;
    const writer = new Writer(repo, plan, nowMs, warnings);
    await writer.start(config);
    for (let start = 0; start < prepared.length; start += BULK_CHUNK) {
      await writer.writeChunk(prepared.slice(start, start + BULK_CHUNK));
      ctx.progress({ phase: WRITE_PHASE, done: Math.min(start + BULK_CHUNK, prepared.length), total: prepared.length });
      ctx.throwIfCancelled();
    }
    if (writer.position !== config.nextPos)
      await repo.put('meta', { key: 'config', value: { ...config, nextPos: writer.position } });
    await clearUndo(repo);
    const names = [...new Set(writer.media)].sort();
    const present = await Promise.all(names.map((name) => repo.count('media', name)));
    return { ...writer.report, missingMedia: names.filter((_, i) => present[i] === 0) };
  });
}
