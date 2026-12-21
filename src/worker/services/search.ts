// Search executor (API-016, BR-070, ADR-012). The query is parsed and compiled against the
// catalog, the most selective index-backed condition gives the candidates, and the whole query is
// evaluated in JavaScript. Results are produced note by note in note-id order (the "created"
// order: note id, then template ord), so the first page is returned as soon as it is full and
// counting continues in the background; `search.run` with limit 0 then answers with the total.
// Any other sort needs every match: it collects ids and sort keys only, then reads the page.
import type { IDBPDatabase } from 'idb';
import type { Card, CollectionConfig, Deck, Note, Notetype } from '../../domain/model/types';
import { DAY_SECONDS, dayNumber, nextDayStart } from '../../domain/scheduler/day';
import { compileSearch, ratedDays, type Compiled, type SearchCatalog } from '../../domain/search/compile';
import { evaluate, needsCards } from '../../domain/search/evaluate';
import { parseSearch, SearchSyntaxError } from '../../domain/search/parse';
import { choosePlan, indexConditions, type Plan } from '../../domain/search/plan';
import {
  cardSortKey,
  compareSortKeys,
  isCardColumn,
  noteSortKey,
  type SortColumn,
  type SortContext,
  type SortKey,
} from '../../domain/search/sort';
import { RecallError } from '../../shared/errors';
import {
  answeredSince,
  cardIdsOfNotes,
  cardsOfNoteRange,
  cardsOfNotes,
  countAll,
  countKeys,
  distinctKeys,
  getMany,
  notesInRange,
  readKeys,
  scanKeyChunk,
  scanChunk,
} from '../store/repo/cursor';
import { deviceEnv } from './collection';
import type { DayEnv } from './queue';

export type SearchMode = 'cards' | 'notes';

export interface SearchParams {
  query: string;
  mode: SearchMode;
  sort: { column: SortColumn; desc: boolean };
  offset: number;
  limit: number;
}

export interface CardRow {
  id: number;
  nid: number;
  mid: number;
  did: number;
  odid: number;
  ord: number;
  deck: string;
  notetype: string;
  template: string;
  sortField: string | number;
  queue: Card['queue'];
  type: Card['type'];
  due: number;
  ivl: number;
  factor: number;
  /** FSRS difficulty, or null without a memory state. */
  difficulty: number | null;
  reps: number;
  lapses: number;
  flags: number;
  /** The note's creation time (note id, epoch ms), Anki's card "created" column. */
  created: number;
  /** Card modification time, epoch seconds. */
  modified: number;
  noteModified: number;
  tags: string[];
}

export interface NoteRow {
  id: number;
  mid: number;
  notetype: string;
  sortField: string | number;
  tags: string[];
  created: number;
  modified: number;
  cards: number;
}

/** API-016 result; `total` is null while it is still being counted (ask again with limit 0). */
export interface SearchResult {
  total: number | null;
  rows: Array<CardRow | NoteRow>;
}

export interface SearchStats {
  plan: string;
  notesRead: number;
  cardsRead: number;
  keysCollected: number;
}

let env: DayEnv = deviceEnv;
/** Tests fix the clock and timezone; undefined restores the device. */
export function setSearchEnv(next: DayEnv | undefined): void {
  env = next ?? deviceEnv;
}

let stats: SearchStats = { plan: 'scan', notesRead: 0, cardsRead: 0, keysCollected: 0 };
/** Read counts of the last page or full run (TC-191). */
export function lastSearchStats(): SearchStats {
  return { ...stats };
}

const FIRST_BATCH = 128;
const MAX_BATCH = 2048;
/** Card-level candidate sets up to this size are mapped to their notes directly. */
const SMALL_CARD_SET = 2000;

// ---------------------------------------------------------------------------------------------
// Catalog and plan

interface Prepared {
  compiled: Compiled;
  catalog: SearchCatalog;
  plan: Plan;
  notetypes: Map<number, Notetype>;
  decks: Map<number, Deck>;
}

async function prepare(db: IDBPDatabase, query: string): Promise<Prepared> {
  let ast;
  try {
    ast = parseSearch(query);
  } catch (error) {
    if (error instanceof SearchSyntaxError) {
      throw new RecallError('VALIDATION', `search.run: ${error.message}`, {
        field: 'query',
        syntax: error.code,
        position: error.position,
      });
    }
    throw error;
  }
  const meta = (await db.get('meta', 'config')) as { value: CollectionConfig } | undefined;
  if (!meta) throw new RecallError('INTERNAL', 'The collection has no config (collection.open first)');
  const config = meta.value;
  const nowMs = env.now();
  const offset = env.timezoneOffset(nowMs);
  const dayStartSeconds = nextDayStart(nowMs, offset, config.rollover) - DAY_SECONDS;
  const decks = (await db.getAll('decks')) as Deck[];
  const notetypes = (await db.getAll('notetypes')) as Notetype[];
  const tags = (await distinctKeys(db, 'notes', 'tags')).filter((t): t is string => typeof t === 'string');
  const rated = new Map<number, Set<number>>();
  for (const days of ratedDays(ast)) {
    rated.set(days, await answeredSince(db, (dayStartSeconds + DAY_SECONDS - days * DAY_SECONDS) * 1000));
  }
  const catalog: SearchCatalog = {
    decks,
    notetypes,
    tags,
    today: dayNumber(config, nowMs, offset),
    nowSeconds: Math.floor(nowMs / 1000),
    collapseTime: config.collapseTime,
    dayStartSeconds,
    rated,
  };
  const compiled = compileSearch(ast, catalog);
  const accesses = indexConditions(compiled);
  const estimates: number[] = [];
  for (const access of accesses) estimates.push(await countKeys(db, access.store, access.index, access.ranges));
  const totals = { cards: await countAll(db, 'cards'), notes: await countAll(db, 'notes') };
  return {
    compiled,
    catalog,
    plan: choosePlan(accesses, estimates, totals),
    notetypes: new Map(notetypes.map((nt) => [nt.id, nt])),
    decks: new Map(decks.map((d) => [d.id, d])),
  };
}

// ---------------------------------------------------------------------------------------------
// Note-ordered production of matches

/** One match: a card (cards mode) or a note with its matching cards (notes mode). */
interface Match {
  note: Note;
  /** The matching card (cards mode) or the first matching card if read (notes mode). */
  card?: Card;
  /** Notes mode: the note's cards are known to number this many, if read. */
  cardCount?: number;
}

interface Batch {
  entries: Array<{ nid: number; note?: Note }>;
  /** Set when the batch holds every note with an id in [first, last]: ranges replace per-note reads. */
  range?: { first: number; last: number };
}

interface Driver {
  /** The next notes to look at, in order; no entries at the end. */
  next(size: number): Promise<Batch>;
  /** Card ids that can match; undefined: any card of the note. */
  cardFilter?: ReadonlySet<number>;
}

const rangeOf = (ids: readonly number[]): { first: number; last: number } | undefined =>
  ids.length === 0
    ? undefined
    : { first: Math.min(ids[0] ?? 0, ids.at(-1) ?? 0), last: Math.max(ids[0] ?? 0, ids.at(-1) ?? 0) };

function listDriver(nids: number[], desc: boolean, cardFilter?: ReadonlySet<number>): Driver {
  const ordered = desc ? [...nids].reverse() : nids;
  let at = 0;
  return {
    next(size) {
      const ids = ordered.slice(at, at + size);
      at += ids.length;
      return Promise.resolve({ entries: ids.map((nid) => ({ nid })) });
    },
    ...(cardFilter ? { cardFilter } : {}),
  };
}

function scanDriver(db: IDBPDatabase, desc: boolean): Driver {
  let after: number | undefined;
  let done = false;
  return {
    async next(size) {
      if (done) return { entries: [] };
      const notes = await scanChunk<Note>(db, 'notes', {
        ...(after === undefined ? {} : { after }),
        count: size,
        direction: desc ? 'prev' : 'next',
      });
      // A short chunk is the end; the last range runs to the end of the key space.
      const range = rangeOf(notes.map((n) => n.id));
      if (notes.length < size) done = true;
      if (range && done) {
        if (desc) range.first = Number.MIN_SAFE_INTEGER;
        else range.last = Number.MAX_SAFE_INTEGER;
      }
      if (range && after !== undefined) {
        if (desc) range.last = after - 1;
        else range.first = after + 1;
      }
      after = notes[notes.length - 1]?.id;
      stats.notesRead += notes.length;
      return { entries: notes.map((note) => ({ nid: note.id, note })), ...(range ? { range } : {}) };
    },
  };
}

/**
 * Every note in key order, its keys read chunk by chunk as the production asks for batches (#79):
 * a first page needs a few thousand notes, not all of them. Each batch holds every note with a key
 * between its first and last, so it is a key range for the card reads.
 */
function noteKeyDriver(db: IDBPDatabase, desc: boolean, cardFilter: ReadonlySet<number>): Driver {
  let after: number | undefined;
  let done = false;
  return {
    async next(size) {
      if (done) return { entries: [] };
      const ids = await scanKeyChunk(db, 'notes', {
        ...(after === undefined ? {} : { after }),
        count: size,
        direction: desc ? 'prev' : 'next',
      });
      if (ids.length < size) done = true;
      after = ids.at(-1);
      const range = rangeOf(ids);
      return { entries: ids.map((nid) => ({ nid })), ...(range ? { range } : {}) };
    },
    cardFilter,
  };
}

async function driverFor(db: IDBPDatabase, plan: Plan, desc: boolean): Promise<Driver> {
  if (plan.kind === 'scan') return scanDriver(db, desc);
  const { access } = plan;
  const keys = await readKeys(db, access.store, access.index, access.ranges);
  if (access.store === 'notes') return listDriver(keys, desc);
  const cardFilter = new Set(keys);
  if (keys.length <= SMALL_CARD_SET) {
    const cards = await getMany<Card>(db, 'cards', keys);
    stats.cardsRead += cards.length;
    const nids = [...new Set(cards.flatMap((c) => (c ? [c.nid] : [])))].sort((a, b) => a - b);
    return listDriver(nids, desc, cardFilter);
  }
  return noteKeyDriver(db, desc, cardFilter);
}

interface Production {
  /** Matches of the next batch of notes, in order; null at the end. */
  next(): Promise<Match[] | null>;
}

/**
 * Produces matches note by note. `wantCards`: card records are needed even when the note alone
 * decides (rows or card sort keys); otherwise only card ids are read to count them.
 */
function produce(
  db: IDBPDatabase,
  prepared: Prepared,
  driver: Driver,
  mode: SearchMode,
  desc: boolean,
  wantCards: () => boolean,
): Production {
  const { compiled } = prepared;
  const cardLevel = needsCards(compiled);
  const filter = driver.cardFilter;
  let size = FIRST_BATCH;

  return {
    async next() {
      const batch = await driver.next(size);
      size = Math.min(MAX_BATCH, size * 2);
      if (batch.entries.length === 0) return null;
      const { range } = batch;
      let rangeCards: Map<number, Card[]> | undefined;
      // Every card of the batch in one request (when the batch is a key range).
      const loadRangeCards = async (first: number, last: number): Promise<Map<number, Card[]>> => {
        const cards = await cardsOfNoteRange<Card>(db, first, last);
        stats.cardsRead += cards.length;
        const byNote = new Map<number, Card[]>();
        for (const card of cards) {
          if (filter && !filter.has(card.id)) continue;
          const list = byNote.get(card.nid) ?? [];
          list.push(card);
          byNote.set(card.nid, list);
        }
        return byNote;
      };
      // A card-level candidate set needs the cards first: read them by range when it can.
      if (range && filter) rangeCards = await loadRangeCards(range.first, range.last);

      // Card ids per note when a card-level candidate set restricts the notes.
      let entries = batch.entries.map((entry) => ({ ...entry, cids: undefined as number[] | undefined }));
      if (filter) {
        const byNote = rangeCards;
        const ids = byNote
          ? entries.map((e) => (byNote.get(e.nid) ?? []).map((c) => c.id))
          : await cardIdsOfNotes(
              db,
              entries.map((e) => e.nid),
            );
        entries = entries
          .map((e, i) => ({ ...e, cids: (ids[i] ?? []).filter((cid) => filter.has(cid)) }))
          .filter((e) => e.cids.length > 0);
      }

      // Notes not read yet.
      const missing = entries.filter((e) => !e.note).map((e) => e.nid);
      const byId = new Map<number, Note>();
      if (missing.length > 0) {
        const loaded =
          range && missing.length * 2 > batch.entries.length
            ? await notesInRange<Note>(db, range.first, range.last)
            : await getMany<Note>(db, 'notes', missing);
        stats.notesRead += loaded.length;
        for (const note of loaded) if (note) byId.set(note.id, note);
      }

      // Note-level decision.
      const decided: Array<{ note: Note; verdict: boolean | undefined; cids: number[] | undefined }> = [];
      for (const e of entries) {
        const note = e.note ?? byId.get(e.nid);
        if (!note) continue;
        const verdict = evaluate(compiled, note, undefined);
        if (verdict !== false) decided.push({ note, verdict, cids: e.cids });
      }

      // Card records where needed; card ids alone where a note decides and only counts matter.
      // Most notes of a range left: read the range's cards in one request.
      if (range && !rangeCards && decided.length * 2 > batch.entries.length) {
        rangeCards = await loadRangeCards(range.first, range.last);
      }
      const records = new Map<number, Card[]>();
      const counted = new Map<number, number>();
      if (rangeCards) {
        for (const d of decided) records.set(d.note.id, rangeCards.get(d.note.id) ?? []);
      } else {
        const needRecords = decided.filter((d) => d.verdict === undefined || wantCards() || (cardLevel && filter));
        const restricted = needRecords.filter((d) => d.cids);
        const open = needRecords.filter((d) => !d.cids);
        if (restricted.length > 0) {
          const cards = await getMany<Card>(
            db,
            'cards',
            restricted.flatMap((d) => d.cids ?? []),
          );
          stats.cardsRead += cards.length;
          for (const card of cards) {
            if (!card) continue;
            const list = records.get(card.nid) ?? [];
            list.push(card);
            records.set(card.nid, list);
          }
        }
        if (open.length > 0) {
          const lists = await cardsOfNotes<Card>(
            db,
            open.map((d) => d.note.id),
          );
          open.forEach((d, i) => {
            const list = lists[i] ?? [];
            stats.cardsRead += list.length;
            records.set(d.note.id, list);
          });
        }
        const countOnly = decided.filter((d) => !records.has(d.note.id) && !d.cids);
        if (countOnly.length > 0) {
          const ids = await cardIdsOfNotes(
            db,
            countOnly.map((d) => d.note.id),
          );
          countOnly.forEach((d, i) => counted.set(d.note.id, (ids[i] ?? []).length));
        }
      }

      const matches: Match[] = [];
      for (const { note, verdict, cids } of decided) {
        const cards = records.get(note.id);
        if (!cards) {
          // The note decided (true) and only counts are needed.
          const count = cids?.length ?? counted.get(note.id) ?? 0;
          if (mode === 'notes') matches.push({ note, cardCount: count });
          else for (let i = 0; i < count; i += 1) matches.push({ note });
          continue;
        }
        const ordered = [...cards].sort((a, b) => (desc ? b.ord - a.ord : a.ord - b.ord));
        const matching = ordered.filter((card) => verdict === true || evaluate(compiled, note, card) === true);
        if (mode === 'cards') {
          for (const card of matching) matches.push({ note, card });
        } else if (matching.length > 0) {
          const first = desc ? matching[matching.length - 1] : matching[0];
          matches.push({ note, ...(first ? { card: first } : {}), ...(cids ? {} : { cardCount: cards.length }) });
        }
      }
      return matches;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Rows

function templateName(notetypes: Map<number, Notetype>, mid: number, ord: number): string {
  const nt = notetypes.get(mid);
  if (!nt) return '';
  const tmpl = nt.type === 1 ? nt.tmpls[0] : nt.tmpls.find((t) => t.ord === ord);
  return tmpl?.name ?? '';
}

function cardRow(prepared: Prepared, card: Card, note: Note): CardRow {
  return {
    id: card.id,
    nid: card.nid,
    mid: note.mid,
    did: card.did,
    odid: card.odid,
    ord: card.ord,
    deck: prepared.decks.get(card.did)?.name ?? '',
    notetype: prepared.notetypes.get(note.mid)?.name ?? '',
    template: templateName(prepared.notetypes, note.mid, card.ord),
    sortField: note.sfld,
    queue: card.queue,
    type: card.type,
    due: card.due,
    ivl: card.ivl,
    factor: card.factor,
    difficulty: card.fsrs?.d ?? null,
    reps: card.reps,
    lapses: card.lapses,
    flags: card.flags,
    created: card.nid,
    modified: card.mod,
    noteModified: note.mod,
    tags: note.tags,
  };
}

async function noteRows(db: IDBPDatabase, prepared: Prepared, matches: readonly Match[]): Promise<NoteRow[]> {
  const unknown = matches.filter((m) => m.cardCount === undefined).map((m) => m.note.id);
  const ids = await cardIdsOfNotes(db, unknown);
  const counts = new Map(unknown.map((nid, i) => [nid, (ids[i] ?? []).length] as const));
  return matches.map(({ note, cardCount }) => ({
    id: note.id,
    mid: note.mid,
    notetype: prepared.notetypes.get(note.mid)?.name ?? '',
    sortField: note.sfld,
    tags: note.tags,
    created: note.id,
    modified: note.mod,
    cards: cardCount ?? counts.get(note.id) ?? 0,
  }));
}

// ---------------------------------------------------------------------------------------------
// Totals that need no scan

async function quickTotal(db: IDBPDatabase, prepared: Prepared, mode: SearchMode): Promise<number | undefined> {
  const { compiled, plan } = prepared;
  if (compiled.kind === 'all') return countAll(db, mode);
  if (plan.kind !== 'index' || !plan.access.exact) return undefined;
  const root = compiled.kind === 'note' || compiled.kind === 'card' ? compiled.index : undefined;
  if (root !== plan.access) return undefined;
  if ((mode === 'cards') !== (plan.access.store === 'cards')) return undefined;
  return (await readKeys(db, plan.access.store, plan.access.index, plan.access.ranges)).length;
}

// ---------------------------------------------------------------------------------------------
// Background totals

interface Pending {
  key: string;
  total: Promise<number>;
  stop: () => void;
}
let pending: Pending | undefined;

const keyOf = (query: string, mode: SearchMode): string => `${mode}\u0000${query}`;

async function countRest(production: Production, already: number, stopped: () => boolean): Promise<number> {
  let total = already;
  for (;;) {
    if (stopped()) throw new RecallError('CANCELLED', 'Superseded by a newer search');
    const matches = await production.next();
    if (!matches) return total;
    total += matches.length;
  }
}

// ---------------------------------------------------------------------------------------------
// Entry points

interface Checks {
  throwIfCancelled(): void;
}

async function streamed(
  db: IDBPDatabase,
  prepared: Prepared,
  params: SearchParams,
  checks: Checks,
): Promise<SearchResult> {
  const { mode, offset, limit } = params;
  const desc = params.sort.desc;
  const driver = await driverFor(db, prepared.plan, desc);
  let pageFull = false;
  const production = produce(db, prepared, driver, mode, desc, () => !pageFull);
  const page: Match[] = [];
  let seen = 0;
  for (;;) {
    checks.throwIfCancelled();
    const matches = await production.next();
    if (!matches) break;
    for (const match of matches) {
      if (seen >= offset && page.length < limit) page.push(match);
      seen += 1;
    }
    if (page.length >= limit) {
      pageFull = true;
      break;
    }
  }
  const rows = await toRows(db, prepared, page, mode);
  if (!pageFull) return { total: seen, rows };
  const quick = await quickTotal(db, prepared, mode);
  if (quick !== undefined) return { total: quick, rows };
  let stopped = false;
  const total = countRest(production, seen, () => stopped);
  total.catch(() => undefined);
  pending = { key: keyOf(params.query, mode), total, stop: () => (stopped = true) };
  return { total: null, rows };
}

async function toRows(
  db: IDBPDatabase,
  prepared: Prepared,
  page: readonly Match[],
  mode: SearchMode,
): Promise<SearchResult['rows']> {
  if (mode === 'notes') return noteRows(db, prepared, page);
  // Card records are always read for page matches (wantCards is true until the page is full).
  return page.flatMap(({ note, card }) => (card ? [cardRow(prepared, card, note)] : []));
}

interface Entry {
  id: number;
  nid: number;
  ord: number;
  key: SortKey;
}

async function sorted(
  db: IDBPDatabase,
  prepared: Prepared,
  params: SearchParams,
  checks: Checks,
): Promise<SearchResult> {
  const { mode, sort, offset, limit } = params;
  const ctx: SortContext = {
    deckName: (did) => prepared.decks.get(did)?.name ?? '',
    templateName: (mid, ord) => templateName(prepared.notetypes, mid, ord),
    today: prepared.catalog.today,
  };
  const driver = await driverFor(db, prepared.plan, false);
  const wantCards = mode === 'cards' || isCardColumn(sort.column);
  const production = produce(db, prepared, driver, mode, false, () => wantCards);
  // Only ids and sort keys are kept (BR-070 step 5).
  const entries: Entry[] = [];
  for (;;) {
    checks.throwIfCancelled();
    const matches = await production.next();
    if (!matches) break;
    for (const { note, card } of matches) {
      if (mode === 'cards' && card) {
        entries.push({ id: card.id, nid: note.id, ord: card.ord, key: cardSortKey(sort.column, card, note, ctx) });
      } else if (mode === 'notes') {
        entries.push({ id: note.id, nid: note.id, ord: 0, key: noteSortKey(sort.column, note, card, ctx) });
      }
    }
  }
  stats.keysCollected = entries.length;
  const sign = sort.desc ? -1 : 1;
  entries.sort((a, b) => sign * (compareSortKeys(a.key, b.key) || a.nid - b.nid || a.ord - b.ord));
  const slice = entries.slice(offset, offset + limit);
  const notes = await getMany<Note>(
    db,
    'notes',
    slice.map((e) => e.nid),
  );
  if (mode === 'notes') {
    const matches = notes.flatMap((note) => (note ? [{ note }] : []));
    return { total: entries.length, rows: await noteRows(db, prepared, matches) };
  }
  const cards = await getMany<Card>(
    db,
    'cards',
    slice.map((e) => e.id),
  );
  const rows = cards.flatMap((card, i) => {
    const note = notes[i];
    return card && note ? [cardRow(prepared, card, note)] : [];
  });
  return { total: entries.length, rows };
}

/** API-016 `search.run`. */
export async function runSearch(db: IDBPDatabase, params: SearchParams, checks: Checks): Promise<SearchResult> {
  const key = keyOf(params.query, params.mode);
  const previous = pending;
  if (params.limit === 0 && previous?.key === key) {
    pending = undefined;
    return { total: await previous.total, rows: [] };
  }
  previous?.stop();
  pending = undefined;
  stats = { plan: 'scan', notesRead: 0, cardsRead: 0, keysCollected: 0 };
  const prepared = await prepare(db, params.query);
  stats.plan = prepared.plan.kind === 'index' ? prepared.plan.access.condition : 'scan';
  if (params.limit === 0) {
    const quick = await quickTotal(db, prepared, params.mode);
    if (quick !== undefined) return { total: quick, rows: [] };
  }
  if (params.sort.column === 'created') {
    if (params.limit === 0) {
      const driver = await driverFor(db, prepared.plan, false);
      const production = produce(db, prepared, driver, params.mode, false, () => false);
      return { total: await countRest(production, 0, () => false), rows: [] };
    }
    return streamed(db, prepared, params, checks);
  }
  return sorted(db, prepared, params, checks);
}

/** All matching ids in created order (cards or notes); for tests and later packages. */
export async function searchIds(db: IDBPDatabase, query: string, mode: SearchMode): Promise<number[]> {
  const prepared = await prepare(db, query);
  const driver = await driverFor(db, prepared.plan, false);
  const production = produce(db, prepared, driver, mode, false, () => mode === 'cards');
  const ids: number[] = [];
  for (;;) {
    const matches = await production.next();
    if (!matches) return ids;
    for (const { note, card } of matches) ids.push(mode === 'cards' ? (card?.id ?? -1) : note.id);
  }
}
