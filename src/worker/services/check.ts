// Check collection (API-002, FR-009, §11.3) and Check media (API-010, FR-054).
//
// collection.check repairs damage as Anki's Check Database does, then recomputes the derived note
// fields and the daily aggregates and clears the undo stack. It takes an automatic backup first
// and is not undoable. It works in chunks of BULK_CHUNK: each chunk is read, repaired in memory
// (hashing before the transaction) and written in one command, with progress and cancel between
// chunks.
//
// media.check compares the media files referenced by notes (img src, [sound:]) and by note types
// (templates, CSS url()) with the media store. Names starting with "_" count as used (Anki keeps
// them for templates). media.deleteUnused re-checks every name inside the deleting command.
import type { Card, CollectionConfig, Deck, MediaFile, MetaRecord, Note, Notetype } from '../../domain/model/types';
import { dayNumber } from '../../domain/scheduler/day';
import { generateCards } from '../../domain/template/generate';
import { RecallError } from '../../shared/errors';
import type { MethodContext } from '../rpc/types';
import { createReader, createRepo, type Reader, type Repo } from '../store/repo';
import { BULK_CHUNK, runCommand } from '../store/tx';
import { backupBeforeDestructive } from './autoBackup';
import { collectionDb, deriveFields, deviceEnv, type CollectionEnv } from './collection';
import { mediaReferences } from './io/text/media';
import { rebuildStats } from './statsRebuild';
import { clearUndo } from './undo';

export const CHECK_PHASE = 'collection.check';
const DEFAULT_DECK_ID = 1;
/** Anki: new-card positions above this are renumbered. */
const MAX_POSITION = 1_000_000;

export interface CheckFixes {
  /** Cards whose note does not exist (deleted). */
  orphanedCards: number;
  /** Notes whose note type does not exist (deleted with their cards). */
  notesWithoutNotetype: number;
  /** Cards in a deck that does not exist (moved home or to the Default deck). */
  cardsWithoutDeck: number;
  /** New cards with an invalid position (renumbered at the end), review cards with an invalid due (due today). */
  invalidDue: number;
  /** odid/odue set outside a filtered deck (home due restored), or a filtered card without a home deck. */
  invalidOdue: number;
  /** Notes whose field count differs from the note type (padded, or extra fields joined into the last). */
  fieldCounts: number;
  /** Cards the note type's templates call for that did not exist (generated). */
  missingCards: number;
}

export interface CheckReport {
  fixed: CheckFixes;
  rebuilt: {
    /** Notes whose sfld, csum or searchText was stale. */
    notes: number;
    /** Daily aggregate records written by the rebuild. */
    dailyStats: number;
  };
  durationMs: number;
}

type Env = Pick<CollectionEnv, 'now' | 'timezoneOffset'>;

const noFixes = (): CheckFixes => ({
  orphanedCards: 0,
  notesWithoutNotetype: 0,
  cardsWithoutDeck: 0,
  invalidDue: 0,
  invalidOdue: 0,
  fieldCounts: 0,
  missingCards: 0,
});

/** Anki's fix_field_count: pad with empty fields; join extra fields into the last one with "; ". */
export function fixFieldCount(fields: readonly string[], count: number): string[] {
  const out = [...fields];
  while (out.length < count) out.push('');
  while (out.length > count && count > 0) {
    const extra = out.pop() ?? '';
    out[out.length - 1] = `${out.at(-1) ?? ''}; ${extra}`;
  }
  return out;
}

async function readConfig(repo: Repo): Promise<{ record: MetaRecord; config: CollectionConfig }> {
  const record = await repo.get('meta', 'config');
  if (!record) throw new RecallError('INTERNAL', 'The collection has no config (collection.open first)');
  return { record, config: record.value as CollectionConfig };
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

interface Scope {
  notetypes: Map<number, Notetype>;
  decks: Map<number, Deck>;
  isNormal(did: number): boolean;
}

async function loadScope(reader: Reader): Promise<Scope> {
  const notetypes = new Map((await reader.getAll('notetypes')).map((nt) => [nt.id, nt] as const));
  const decks = new Map((await reader.getAll('decks')).map((d) => [d.id, d] as const));
  return { notetypes, decks, isNormal: (did) => decks.get(did)?.dyn === 0 };
}

interface NoteChunkPlan {
  deleteNotes: number[];
  deleteCards: number[];
  /** Notes to write; `edited` when the user's fields changed (mod stamped). */
  notes: Array<{ note: Note; edited: boolean }>;
  /** Missing cards per note: [nid, ord, did]. */
  create: Array<{ nid: number; cards: Array<{ ord: number; did: number }> }>;
}

/** Pass 1: notes without a note type, field counts, derived fields and missing cards. */
async function planNotes(
  reader: Reader,
  scope: Scope,
  chunk: readonly Note[],
  fixes: CheckFixes,
): Promise<{ plan: NoteChunkPlan; stale: number }> {
  const first = chunk[0];
  const last = chunk.at(-1);
  const plan: NoteChunkPlan = { deleteNotes: [], deleteCards: [], notes: [], create: [] };
  if (!first || !last) return { plan, stale: 0 };
  const ids = new Set(chunk.map((n) => n.id));
  const cardsOf = new Map<number, Card[]>();
  for (const card of await reader.getAllFromIndex('cards', 'nid', IDBKeyRange.bound(first.id, last.id))) {
    if (!ids.has(card.nid)) continue;
    cardsOf.set(card.nid, [...(cardsOf.get(card.nid) ?? []), card]);
  }
  let stale = 0;
  for (const note of chunk) {
    const cards = cardsOf.get(note.id) ?? [];
    const notetype = scope.notetypes.get(note.mid);
    if (!notetype) {
      fixes.notesWithoutNotetype += 1;
      plan.deleteNotes.push(note.id);
      plan.deleteCards.push(...cards.map((c) => c.id));
      continue;
    }
    let fields = note.fields;
    let edited = false;
    if (fields.length !== notetype.flds.length) {
      fields = fixFieldCount(fields, notetype.flds.length);
      fixes.fieldCounts += 1;
      edited = true;
    }
    const derived = await deriveFields(fields, notetype);
    const isStale = derived.sfld !== note.sfld || derived.csum !== note.csum || derived.searchText !== note.searchText;
    if (isStale) stale += 1;
    if (edited || isStale) plan.notes.push({ note: { ...note, fields, ...derived }, edited });

    const home = cards.map((c) => (c.odid !== 0 ? c.odid : c.did)).find((did) => scope.isNormal(did));
    const target = home ?? (notetype.did && scope.isNormal(notetype.did) ? notetype.did : DEFAULT_DECK_ID);
    const generated = generateCards(notetype, fields, target);
    if (generated.error !== undefined) continue;
    const have = new Set(cards.map((c) => c.ord));
    const missing = generated.cards
      .filter((c) => !have.has(c.ord))
      .map((c) => ({ ord: c.ord, did: scope.isNormal(c.did) ? c.did : target }));
    if (missing.length > 0) {
      fixes.missingCards += missing.length;
      plan.create.push({ nid: note.id, cards: missing });
    }
  }
  return { plan, stale };
}

/** Pass 2: orphaned cards, decks, odid/odue and due numbers. Positions are given in the command. */
async function planCards(
  reader: Reader,
  scope: Scope,
  chunk: readonly Card[],
  today: number,
  fixes: CheckFixes,
): Promise<{ deleteCards: number[]; cards: Card[]; renumber: Set<number> }> {
  const exists = new Map<number, boolean>();
  for (const nid of new Set(chunk.map((c) => c.nid))) exists.set(nid, (await reader.get('notes', nid)) !== undefined);
  const deleteCards: number[] = [];
  const cards: Card[] = [];
  const renumber = new Set<number>();
  for (const original of chunk) {
    if (!exists.get(original.nid)) {
      fixes.orphanedCards += 1;
      deleteCards.push(original.id);
      continue;
    }
    let card = original;
    const deck = scope.decks.get(card.did);
    if (!deck) {
      fixes.cardsWithoutDeck += 1;
      const home = card.odid !== 0 && scope.isNormal(card.odid) ? card.odid : DEFAULT_DECK_ID;
      const due = card.odid !== 0 && card.odue !== 0 ? card.odue : card.due;
      card = { ...card, did: home, due, odid: 0, odue: 0 };
    } else if (deck.dyn === 0 && (card.odid !== 0 || card.odue !== 0)) {
      fixes.invalidOdue += 1;
      card = { ...card, due: card.odue !== 0 ? card.odue : card.due, odid: 0, odue: 0 };
    } else if (deck.dyn === 1 && !scope.isNormal(card.odid)) {
      fixes.invalidOdue += 1;
      card = { ...card, odid: DEFAULT_DECK_ID };
    }
    if (card.odid === 0) {
      const validInt = Number.isInteger(card.due);
      if (card.type === 0 && (!validInt || card.due < 0 || card.due > MAX_POSITION)) {
        fixes.invalidDue += 1;
        renumber.add(card.id);
      } else if (card.type === 2 && (!validInt || card.due > MAX_POSITION)) {
        fixes.invalidDue += 1;
        card = { ...card, due: today };
      }
    }
    if (card !== original || renumber.has(card.id)) cards.push(card);
  }
  return { deleteCards, cards, renumber };
}

/** A context for a step inside the check: no progress of its own, cancel still honoured. */
const silent = (ctx: MethodContext): MethodContext => ({ ...ctx, progress: () => undefined });

export async function checkCollection(ctx: MethodContext, env: Env = deviceEnv): Promise<CheckReport> {
  ctx.services.lock.assertWriter();
  const started = env.now();
  await backupBeforeDestructive(ctx);
  const db = await collectionDb(ctx.services);
  const reader = createReader(db);
  const scope = await loadScope(reader);
  const meta = (await reader.get('meta', 'config')) as { value: CollectionConfig } | undefined;
  if (!meta) throw new RecallError('INTERNAL', 'The collection has no config (collection.open first)');
  const today = dayNumber(meta.value, env.now(), env.timezoneOffset(env.now()));
  const total = (await reader.count('notes')) + (await reader.count('cards'));
  const fixes = noFixes();
  let staleNotes = 0;
  let done = 0;
  const report = (): void => {
    ctx.progress({ phase: CHECK_PHASE, done: Math.min(done, total), total });
  };

  // Pass 1: notes.
  let lastNote: number | null = null;
  for (;;) {
    ctx.throwIfCancelled();
    const range: IDBKeyRange | null = lastNote === null ? null : IDBKeyRange.lowerBound(lastNote, true);
    const chunk: Note[] = await reader.getAll('notes', range, BULK_CHUNK);
    const last = chunk.at(-1);
    if (!last) break;
    lastNote = last.id;
    const { plan, stale } = await planNotes(reader, scope, chunk, fixes);
    staleNotes += stale;
    const nowMs = env.now();
    if (plan.deleteNotes.length + plan.notes.length + plan.create.length > 0) {
      await runCommand(db, ['notes', 'cards', 'meta'], ctx.services.lock, async (tx) => {
        const repo = createRepo(tx);
        for (const id of plan.deleteCards) await repo.delete('cards', id);
        for (const id of plan.deleteNotes) await repo.delete('notes', id);
        for (const { note, edited } of plan.notes) {
          if (edited) await repo.save('notes', note, nowMs);
          else await repo.put('notes', note);
        }
        if (plan.create.length > 0) {
          const { record, config } = await readConfig(repo);
          let position = config.nextPos;
          const count = plan.create.reduce((n, c) => n + c.cards.length, 0);
          const ids = await repo.nextIds('cards', nowMs, count);
          let i = 0;
          for (const { nid, cards } of plan.create) {
            for (const { ord, did } of cards) {
              await repo.save('cards', newCard(ids[i] ?? 0, nid, ord, did, position), nowMs);
              i += 1;
            }
            position += 1;
          }
          await repo.put('meta', { ...record, value: { ...config, nextPos: position } });
        }
      });
    }
    done += chunk.length;
    report();
    if (chunk.length < BULK_CHUNK) break;
  }

  // Pass 2: cards.
  let lastCard: number | null = null;
  for (;;) {
    ctx.throwIfCancelled();
    const range: IDBKeyRange | null = lastCard === null ? null : IDBKeyRange.lowerBound(lastCard, true);
    const chunk: Card[] = await reader.getAll('cards', range, BULK_CHUNK);
    const last = chunk.at(-1);
    if (!last) break;
    lastCard = last.id;
    const plan = await planCards(reader, scope, chunk, today, fixes);
    const nowMs = env.now();
    if (plan.deleteCards.length + plan.cards.length > 0) {
      await runCommand(db, ['cards', 'meta'], ctx.services.lock, async (tx) => {
        const repo = createRepo(tx);
        for (const id of plan.deleteCards) await repo.delete('cards', id);
        let position: number | null = null;
        const { record, config } = await readConfig(repo);
        for (const card of plan.cards) {
          if (plan.renumber.has(card.id)) {
            position ??= config.nextPos;
            await repo.save('cards', { ...card, due: position }, nowMs);
            position += 1;
          } else {
            await repo.save('cards', card, nowMs);
          }
        }
        if (position !== null) await repo.put('meta', { ...record, value: { ...config, nextPos: position } });
      });
    }
    done += chunk.length;
    report();
    if (chunk.length < BULK_CHUNK) break;
  }

  // Derived aggregates, then the undo stack (§11.3: the check is not undoable).
  ctx.throwIfCancelled();
  const stats = await rebuildStats(silent(ctx), env);
  await runCommand(db, ['undo'], ctx.services.lock, async (tx) => {
    await clearUndo(createRepo(tx));
  });

  return {
    fixed: fixes,
    rebuilt: { notes: staleNotes, dailyStats: stats.records },
    durationMs: Math.max(0, env.now() - started),
  };
}

// --- Media (API-010, FR-054) ---

export interface MediaCheckResult {
  /** Referenced by notes but not stored, with the referencing note ids. */
  missing: Array<{ name: string; noteIds: number[] }>;
  /** Stored but referenced by no note or note type. */
  unused: string[];
}

const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/gi;
const HAS_SCHEME = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/;

function cssReferences(css: string): string[] {
  const names: string[] = [];
  for (const match of css.matchAll(CSS_URL)) {
    const raw = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (raw === '' || HAS_SCHEME.test(raw)) continue;
    try {
      names.push(decodeURIComponent(raw));
    } catch {
      names.push(raw);
    }
  }
  return names;
}

function notetypeReferences(notetypes: readonly Notetype[]): Set<string> {
  const used = new Set<string>();
  for (const nt of notetypes) {
    for (const t of nt.tmpls)
      for (const name of [...mediaReferences(t.qfmt), ...mediaReferences(t.afmt)]) used.add(name);
    for (const name of [...mediaReferences(nt.css), ...cssReferences(nt.css)]) used.add(name);
  }
  return used;
}

function addNoteReferences(note: Note, into: Map<number, string[]> | Set<string>): void {
  const names = note.fields.flatMap((field) => mediaReferences(field));
  if (into instanceof Set) for (const name of names) into.add(name);
  else if (names.length > 0) into.set(note.id, names);
}

const keptByConvention = (name: string): boolean => name.startsWith('_');

export async function checkMedia(ctx: MethodContext): Promise<MediaCheckResult> {
  const reader = createReader(await collectionDb(ctx.services));
  const stored = new Set<string>();
  let lastName: string | null = null;
  for (;;) {
    ctx.throwIfCancelled();
    const range: IDBKeyRange | null = lastName === null ? null : IDBKeyRange.lowerBound(lastName, true);
    const chunk: MediaFile[] = await reader.getAll('media', range, BULK_CHUNK);
    for (const file of chunk) stored.add(file.name);
    const last = chunk.at(-1);
    if (!last || chunk.length < BULK_CHUNK) break;
    lastName = last.name;
  }

  const used = notetypeReferences(await reader.getAll('notetypes'));
  const missing = new Map<string, Set<number>>();
  let lastNote: number | null = null;
  for (;;) {
    ctx.throwIfCancelled();
    const range: IDBKeyRange | null = lastNote === null ? null : IDBKeyRange.lowerBound(lastNote, true);
    const chunk: Note[] = await reader.getAll('notes', range, BULK_CHUNK);
    const refs = new Map<number, string[]>();
    for (const note of chunk) addNoteReferences(note, refs);
    for (const [noteId, names] of refs) {
      for (const name of names) {
        used.add(name);
        if (!stored.has(name)) missing.set(name, (missing.get(name) ?? new Set()).add(noteId));
      }
    }
    const last = chunk.at(-1);
    if (!last || chunk.length < BULK_CHUNK) break;
    lastNote = last.id;
  }

  return {
    missing: [...missing]
      .map(([name, ids]) => ({ name, noteIds: [...ids].sort((a, b) => a - b) }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
    unused: [...stored].filter((name) => !used.has(name) && !keptByConvention(name)).sort(),
  };
}

/** Deletes the given files that are still stored and unused when the command runs. */
export async function deleteUnusedMedia(ctx: MethodContext, names: readonly string[]): Promise<{ deleted: number }> {
  ctx.services.lock.assertWriter();
  if (names.length === 0) return { deleted: 0 };
  await backupBeforeDestructive(ctx);
  const db = await collectionDb(ctx.services);
  return runCommand(db, ['media', 'notes', 'notetypes'], ctx.services.lock, async (tx) => {
    const repo = createRepo(tx);
    // Re-check inside the command: only IndexedDB requests are awaited here.
    const used = notetypeReferences(await repo.getAll('notetypes'));
    for (const note of await repo.getAll('notes')) addNoteReferences(note, used);
    let deleted = 0;
    for (const name of new Set(names)) {
      if (used.has(name) || keptByConvention(name)) continue;
      if ((await repo.get('media', name)) === undefined) continue;
      await repo.delete('media', name);
      deleted += 1;
    }
    return { deleted };
  });
}
