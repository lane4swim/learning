// Notes (API-007, API-008; FR-045, FR-048–FR-051). Each write is one command over notes, cards,
// the config record (nextPos, BR-062) and the undo store (§8.4.3 rule 1, §11.3). Field hashing and
// card generation happen before the transaction (rule 2); inside it only IndexedDB requests are
// awaited.
import { stripHtml } from '../../domain/model/derive';
import { normaliseTags, renameTagIn, tagMatches } from '../../domain/model/tags';
import type { Card, CollectionConfig, MetaRecord, Note, Notetype } from '../../domain/model/types';
import { generateCards, type GeneratedCard } from '../../domain/template/generate';
import { RecallError } from '../../shared/errors';
import type { WorkerServices } from '../rpc/types';
import { createReader, createRepo, type Repo } from '../store/repo';
import { distinctKeys } from '../store/repo/cursor';
import { runCommand } from '../store/tx';
import { collectionDb, deriveFields, deviceEnv, newNoteGuid, type CollectionEnv } from './collection';
import { createUndoLog, type UndoLog } from './undoLog';

type NotesEnv = Pick<CollectionEnv, 'now'>;

const NOTE_STORES = ['notes', 'cards', 'meta', 'undo'];
const TAG_STORES = ['notes', 'undo'];

export const NO_CLOZE = 'no cloze found';

export interface AddNoteInput {
  notetypeId: number;
  deckId: number;
  fields: string[];
  tags: string[];
}

export interface AddNoteResult {
  noteId: number;
  cardIds: number[];
  /** Same note type and first field as an existing note (FR-048); the note is saved anyway. */
  duplicate: boolean;
}

export interface UpdateNoteInput {
  noteId: number;
  fields: string[];
  tags: string[];
}

export interface UpdateNoteResult {
  /** All cards of the note, in ord order. */
  cardIds: number[];
  cardsAdded: number;
  /** 'no cloze found' when a cloze note lost its clozes (BR-051: an edit warns). */
  warnings: string[];
}

export interface DeleteNotesResult {
  deleted: number;
  cards: number;
}

export interface NoteWithCards {
  note: Note;
  cardIds: number[];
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

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

const byOrd = (a: Card, b: Card): number => a.ord - b.ord;

/** Fields must match the note type and the first field must have content (§10.5). */
function checkFields(notetype: Notetype, fields: readonly string[]): void {
  if (fields.length !== notetype.flds.length) {
    throw new RecallError('VALIDATION', `${notetype.name} has ${String(notetype.flds.length)} fields`, {
      field: 'fields',
    });
  }
  if (stripHtml(fields[0] ?? '').trim() === '') {
    throw new RecallError('VALIDATION', 'The first field is empty', { field: 'fields' });
  }
}

async function requireNotetype(repo: Pick<Repo, 'get'>, id: number): Promise<Notetype> {
  const notetype = await repo.get('notetypes', id);
  if (!notetype) throw new RecallError('NOT_FOUND', `Note type ${String(id)} does not exist`);
  return notetype;
}

async function requireNote(repo: Pick<Repo, 'get'>, id: number): Promise<Note> {
  const note = await repo.get('notes', id);
  if (!note) throw new RecallError('NOT_FOUND', `Note ${String(id)} does not exist`);
  return note;
}

async function readConfig(repo: Repo, undo: UndoLog): Promise<{ record: MetaRecord; config: CollectionConfig }> {
  const record = await repo.get('meta', 'config');
  if (!record) throw new RecallError('NOT_FOUND', 'The collection has no config record');
  undo.before('meta', 'config', record);
  return { record, config: record.value as CollectionConfig };
}

/** Writes the cards of one note at the next position (one position per note, BR-062, D-42). */
async function writeCards(
  repo: Repo,
  undo: UndoLog,
  nid: number,
  cards: readonly GeneratedCard[],
  nowMs: number,
): Promise<number[]> {
  if (cards.length === 0) return [];
  const { record, config } = await readConfig(repo, undo);
  const ids = await repo.nextIds('cards', nowMs, cards.length);
  const due = config.nextPos;
  for (const [i, { ord, did }] of cards.entries()) {
    const id = ids[i] ?? 0;
    undo.before('cards', id, null);
    await repo.save('cards', newCard(id, nid, ord, did, due), nowMs);
  }
  await repo.put('meta', { ...record, value: { ...config, nextPos: due + 1 } });
  return ids;
}

/** FR-048: another note of the same type whose HTML-stripped first field is the same. */
async function isDuplicate(repo: Repo, note: Pick<Note, 'id' | 'mid' | 'csum' | 'fields'>): Promise<boolean> {
  const first = stripHtml(note.fields[0] ?? '');
  const candidates = await repo.getAllFromIndex('notes', 'dup', [note.mid, note.csum]);
  return candidates.some((other) => other.id !== note.id && stripHtml(other.fields[0] ?? '') === first);
}

/** notes.add (API-007). */
export async function addNote(
  services: WorkerServices,
  input: AddNoteInput,
  env: NotesEnv = deviceEnv,
): Promise<AddNoteResult> {
  const db = await collectionDb(services);
  const notetype = await requireNotetype(createReader(db), input.notetypeId);
  checkFields(notetype, input.fields);
  const generated = generateCards(notetype, input.fields, input.deckId);
  if (generated.error !== undefined) {
    throw new RecallError('VALIDATION', 'The note has no cloze deletion', { field: 'fields', reason: NO_CLOZE });
  }
  if (generated.cards.length === 0) {
    throw new RecallError('VALIDATION', 'The note would create no cards', { field: 'fields', reason: 'noCards' });
  }
  const derived = await deriveFields(input.fields, notetype);
  const guid = newNoteGuid();
  const tags = normaliseTags(input.tags);
  const nowMs = env.now();

  return runCommand(db, [...NOTE_STORES, 'decks'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    for (const did of new Set(generated.cards.map((card) => card.did))) {
      const deck = await repo.get('decks', did);
      if (!deck) throw new RecallError('NOT_FOUND', `Deck ${String(did)} does not exist`);
      if (deck.dyn === 1) {
        throw new RecallError('VALIDATION', 'Notes cannot be added to a filtered deck', { field: 'deckId' });
      }
    }
    const [noteId = nowMs] = await repo.nextIds('notes', nowMs);
    const note: Note = { id: noteId, guid, mid: notetype.id, mod: 0, tags, fields: [...input.fields], ...derived };
    const duplicate = await isDuplicate(repo, note);
    undo.before('notes', noteId, null);
    await repo.save('notes', note, nowMs);
    const cardIds = await writeCards(repo, undo, noteId, generated.cards, nowMs);
    await undo.commit(repo, 'notes.add', nowMs, { noteId });
    return { noteId, cardIds, duplicate };
  });
}

/** The deck new cards of an existing note go to: the home deck of its lowest-ord card. */
function homeDeck(cards: readonly Card[], fallback: number): number {
  const first = [...cards].sort(byOrd)[0];
  if (!first) return fallback;
  return first.odid !== 0 ? first.odid : first.did;
}

/** notes.update (API-008, FR-049): never deletes cards; adds cards for newly non-empty templates. */
export async function updateNote(
  services: WorkerServices,
  input: UpdateNoteInput,
  env: NotesEnv = deviceEnv,
): Promise<UpdateNoteResult> {
  const db = await collectionDb(services);
  const reader = createReader(db);
  const stored = await requireNote(reader, input.noteId);
  const notetype = await requireNotetype(reader, stored.mid);
  checkFields(notetype, input.fields);
  const derived = await deriveFields(input.fields, notetype);
  const tags = normaliseTags(input.tags);
  const nowMs = env.now();

  return runCommand(db, NOTE_STORES, services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    const note = await requireNote(repo, input.noteId);
    const cards = await repo.getAllFromIndex('cards', 'nid', note.id);
    const config = (await repo.get('meta', 'config'))?.value as CollectionConfig | undefined;
    const generated = generateCards(notetype, input.fields, homeDeck(cards, config?.curDeck ?? 1));
    const have = new Set(cards.map((card) => card.ord));
    const missing = generated.cards.filter((card) => !have.has(card.ord));
    const warnings = generated.error !== undefined ? [NO_CLOZE] : [];

    const next: Note = { ...note, fields: [...input.fields], tags, ...derived };
    const unchanged = sameList(next.fields, note.fields) && sameList(tags, note.tags);
    let added: number[] = [];
    if (!unchanged || missing.length > 0) {
      undo.before('notes', note.id, note);
      if (!unchanged) await repo.save('notes', next, nowMs);
      added = await writeCards(repo, undo, note.id, missing, nowMs);
      await undo.commit(repo, 'notes.update', nowMs, { noteId: note.id });
    }
    const all = [
      ...cards.map((card) => ({ id: card.id, ord: card.ord })),
      ...missing.map((card, i) => ({ id: added[i] ?? 0, ord: card.ord })),
    ].sort((a, b) => a.ord - b.ord);
    return { cardIds: all.map((c) => c.id), cardsAdded: added.length, warnings };
  });
}

/** notes.delete (API-008, FR-050): removes the notes and their cards; the revlog stays (Anki). */
export async function deleteNotes(
  services: WorkerServices,
  noteIds: readonly number[],
  env: NotesEnv = deviceEnv,
): Promise<DeleteNotesResult> {
  const db = await collectionDb(services);
  const nowMs = env.now();
  return runCommand(db, ['notes', 'cards', 'undo'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    let deleted = 0;
    let cardCount = 0;
    for (const id of new Set(noteIds)) {
      const note = await repo.get('notes', id);
      if (!note) continue;
      for (const card of await repo.getAllFromIndex('cards', 'nid', id)) {
        undo.before('cards', card.id, card);
        await repo.delete('cards', card.id);
        cardCount += 1;
      }
      undo.before('notes', id, note);
      await repo.delete('notes', id);
      deleted += 1;
    }
    if (deleted > 0) await undo.commit(repo, 'notes.delete', nowMs, { noteIds: [...noteIds] });
    return { deleted, cards: cardCount };
  });
}

/** notes.get (API-008). */
export async function getNote(services: WorkerServices, noteId: number): Promise<NoteWithCards> {
  const reader = createReader(await collectionDb(services));
  const note = await requireNote(reader, noteId);
  const cards = await reader.getAllFromIndex('cards', 'nid', noteId);
  return { note, cardIds: cards.sort(byOrd).map((card) => card.id) };
}

/** The distinct tags of the collection, one spelling per tag (the first in index order). */
async function distinctTags(services: WorkerServices): Promise<string[]> {
  const keys = await distinctKeys(await collectionDb(services), 'notes', 'tags');
  return normaliseTags(keys.filter((key): key is string => typeof key === 'string'));
}

/** notes.tags (API-008): distinct tags starting with `prefix` (case-insensitive), sorted. */
export async function listTags(services: WorkerServices, prefix = '', limit?: number): Promise<string[]> {
  const lower = prefix.toLowerCase();
  const tags = (await distinctTags(services))
    .filter((tag) => tag.toLowerCase().startsWith(lower))
    .sort((a, b) => {
      const x = a.toLowerCase();
      const y = b.toLowerCase();
      return x < y ? -1 : x > y ? 1 : 0;
    });
  return limit === undefined ? tags : tags.slice(0, limit);
}

/** notes.renameTag (API-008, FR-051): renames `from` and its children on every note. */
export async function renameTag(
  services: WorkerServices,
  from: string,
  to: string,
  env: NotesEnv = deviceEnv,
): Promise<{ changed: number }> {
  const db = await collectionDb(services);
  // Every spelling in the index that the rename reaches (the index is case-sensitive).
  const keys = (await distinctKeys(db, 'notes', 'tags')).filter(
    (key): key is string => typeof key === 'string' && tagMatches(key, from),
  );
  const nowMs = env.now();
  return runCommand(db, TAG_STORES, services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    const seen = new Set<number>();
    let changed = 0;
    for (const key of keys) {
      for (const note of await repo.getAllFromIndex('notes', 'tags', key)) {
        if (seen.has(note.id)) continue;
        seen.add(note.id);
        const tags = renameTagIn(note.tags, from, to);
        if (sameList(tags, note.tags)) continue;
        undo.before('notes', note.id, note);
        await repo.save('notes', { ...note, tags }, nowMs);
        changed += 1;
      }
    }
    if (changed > 0) await undo.commit(repo, 'notes.renameTag', nowMs, { from, to });
    return { changed };
  });
}
