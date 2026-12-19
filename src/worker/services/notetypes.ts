// Note types (API-006; FR-035…FR-042). save follows Anki's Fields and Cards dialogs: fields and
// templates keep their identity through renames and reorders by the stored `ord` the client sends
// back (null for a new item); notes, template references and cards are rewritten in one command.
// Everything is prepared before the transaction (hashing, parsing, card generation, §8.4.3
// rule 2). Structure changes clear the undo stack (§11.3, D-45); text and CSS edits are undoable.
import { stripHtml } from '../../domain/model/derive';
import { stockCollection } from '../../domain/model/stock';
import type { Card, CollectionConfig, Note, Notetype, NotetypeField, NotetypeTemplate } from '../../domain/model/types';
import { generateCards } from '../../domain/template/generate';
import { parseTemplate } from '../../domain/template/parse';
import { removeFieldRefs, renameFieldRefs } from '../../domain/template/rename';
import { RecallError } from '../../shared/errors';
import type { MethodContext, WorkerServices } from '../rpc/types';
import { createReader, createRepo, type Repo } from '../store/repo';
import { cardsOfNotes, countKeys } from '../store/repo/cursor';
import { runCommand } from '../store/tx';
import { backupBeforeDestructive } from './autoBackup';
import { collectionDb, deriveFields, deviceEnv, type CollectionEnv } from './collection';
import { clearUndo } from './undo';
import { createUndoLog } from './undoLog';

type NotetypesEnv = Pick<CollectionEnv, 'now'>;

export interface NotetypeSummary {
  id: number;
  name: string;
  type: 0 | 1;
  /** Field names in field order (ord). */
  fields: string[];
  /** Notes of this type (FR-035). */
  notes: number;
}

/** A field or template as the client sends it back: the stored ord, or null for a new one. */
export type Incoming<T extends { ord: number }> = Omit<T, 'ord'> & { ord: number | null };

export interface NotetypeInput extends Omit<Notetype, 'flds' | 'tmpls'> {
  flds: Array<Incoming<NotetypeField>>;
  tmpls: Array<Incoming<NotetypeTemplate>>;
}

export interface SaveNotetypeResult {
  /** Fields or templates were added, deleted or reordered (the undo stack was cleared). */
  schemaChanged: boolean;
  cardsAdded: number;
}

export type CloneSource = { notetypeId: number } | { stock: string };

const SAVE_STORES = ['notetypes', 'notes', 'cards', 'meta', 'undo'];

/** Structural equality of JSON-like values, ignoring key order. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  return (
    ka.length === kb.length &&
    ka.every((k) => sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  );
}

const byOrd = <T extends { ord: number }>(a: T, b: T): number => a.ord - b.ord;
const lower = (name: string): string => name.toLowerCase();

async function requireNotetype(reader: { get: Repo['get'] }, id: number): Promise<Notetype> {
  const notetype = await reader.get('notetypes', id);
  if (!notetype) throw new RecallError('NOT_FOUND', `Note type ${String(id)} does not exist`);
  return notetype;
}

/** notetypes.list (FR-035): every note type with its fields and note count, by name. */
export async function listNotetypes(services: WorkerServices): Promise<NotetypeSummary[]> {
  const db = await collectionDb(services);
  const notetypes = await createReader(db).getAll('notetypes');
  const counts = await Promise.all(
    notetypes.map((nt) => countKeys(db, 'notes', 'mid', [{ lower: nt.id, upper: nt.id }])),
  );
  return notetypes
    .map((nt, i) => ({
      id: nt.id,
      name: nt.name,
      type: nt.type,
      fields: [...nt.flds].sort(byOrd).map((field) => field.name),
      notes: counts[i] ?? 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** notetypes.get */
export async function getNotetype(services: WorkerServices, id: number): Promise<Notetype> {
  return requireNotetype(createReader(await collectionDb(services)), id);
}

function invalid(field: string, message: string, reason?: string): RecallError {
  return new RecallError('VALIDATION', message, reason === undefined ? { field } : { field, reason });
}

/** Anki's field name rules: not empty, no `:`, `{`, `}` or `"`, not starting with `#`, `/` or `^`. */
function checkFieldName(name: string): void {
  if (name.trim() === '' || name !== name.trim())
    throw invalid('flds', 'A field name is empty or has surrounding spaces', 'name');
  if (/[:{}"]/u.test(name) || /^[#/^]/u.test(name))
    throw invalid('flds', `“${name}” is not a valid field name`, 'name');
}

/** Each stored ord at most once; a non-null ord must exist in the stored list. */
function checkOrds(
  items: ReadonlyArray<{ ord: number | null }>,
  stored: ReadonlyArray<{ ord: number }>,
  field: string,
): void {
  const known = new Set(stored.map((item) => item.ord));
  const seen = new Set<number>();
  for (const { ord } of items) {
    if (ord === null) continue;
    if (!known.has(ord) || seen.has(ord))
      throw invalid(field, `Unknown or repeated ${field} ord ${String(ord)}`, 'ord');
    seen.add(ord);
  }
}

function checkUnique(names: readonly string[], field: string): void {
  const seen = new Set<string>();
  for (const name of names) {
    if (seen.has(lower(name))) throw invalid(field, `The name “${name}” is used twice`, 'duplicate');
    seen.add(lower(name));
  }
}

/** Renames and removals for the template texts; renames go through placeholders so swaps work. */
function rewriteRefs(text: string, removed: readonly string[], renames: ReadonlyArray<[string, string]>): string {
  let out = text;
  for (const name of removed) out = removeFieldRefs(out, name);
  renames.forEach(([from], i) => {
    out = renameFieldRefs(out, from, `\u0001${String(i)}`);
  });
  renames.forEach(([, to], i) => {
    out = renameFieldRefs(out, `\u0001${String(i)}`, to);
  });
  return out;
}

function checkTemplates(tmpls: readonly NotetypeTemplate[]): void {
  for (const tmpl of tmpls) {
    for (const [side, source] of [
      ['front', tmpl.qfmt],
      ['back', tmpl.afmt],
    ] as const) {
      const parsed = parseTemplate(source);
      if (!parsed.ok) {
        throw new RecallError('TEMPLATE_ERROR', `${tmpl.name} (${side}): ${parsed.error.message}`, {
          template: tmpl.name,
          side,
          message: parsed.error.message,
          position: parsed.error.position,
        });
      }
    }
  }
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

interface Plan {
  notetype: Notetype;
  schemaChanged: boolean;
  /** Notes to write (rewritten fields or derived values). */
  notes: Note[];
  /** Cards whose ord changed. */
  remapped: Card[];
  deleted: Card[];
  /** New cards by note: ord and deck. */
  added: Array<{ nid: number; cards: Array<{ ord: number; did: number }> }>;
  /** Notes before the change, for the undo entry. */
  notesBefore: Map<number, Note>;
}

/** Validates the input and works out every record change, before the transaction. */
async function planSave(services: WorkerServices, input: NotetypeInput): Promise<Plan> {
  const db = await collectionDb(services);
  const reader = createReader(db);
  const stored = await requireNotetype(reader, input.id);

  if (input.name.trim() === '') throw invalid('name', 'The note type name is empty');
  if (input.flds.length === 0) throw invalid('flds', 'A note type needs at least one field');
  if (input.tmpls.length === 0) throw invalid('tmpls', 'A note type needs at least one card type');
  for (const field of input.flds) checkFieldName(field.name);
  checkUnique(
    input.flds.map((f) => f.name),
    'flds',
  );
  checkOrds(input.flds, stored.flds, 'flds');
  for (const tmpl of input.tmpls) {
    if (tmpl.name.trim() === '') throw invalid('tmpls', 'A card type name is empty', 'name');
  }
  checkUnique(
    input.tmpls.map((t) => t.name),
    'tmpls',
  );
  checkOrds(input.tmpls, stored.tmpls, 'tmpls');
  if (stored.type === 1 && (input.tmpls.length !== 1 || input.tmpls[0]?.ord !== 0)) {
    throw invalid('tmpls', 'A cloze note type has exactly one card type', 'cloze');
  }
  if (!Number.isInteger(input.sortf) || input.sortf < 0 || input.sortf >= input.flds.length) {
    throw invalid('sortf', 'The sort field does not exist');
  }

  // Fields: identity by stored ord.
  const storedFields = new Map(stored.flds.map((f) => [f.ord, f]));
  const fieldSource = input.flds.map((f) => f.ord);
  const removed = stored.flds.filter((f) => !fieldSource.includes(f.ord)).map((f) => f.name);
  const renames: Array<[string, string]> = [];
  for (const field of input.flds) {
    const before = field.ord === null ? undefined : storedFields.get(field.ord);
    if (before && before.name !== field.name) renames.push([before.name, field.name]);
  }
  const fieldsMoved = fieldSource.length !== stored.flds.length || fieldSource.some((ord, i) => ord !== i);

  // Templates: identity by stored ord; references follow the field changes.
  const templateSource = input.tmpls.map((t) => t.ord);
  const templatesMoved = templateSource.length !== stored.tmpls.length || templateSource.some((ord, i) => ord !== i);
  const tmpls: NotetypeTemplate[] = input.tmpls.map((t, i) => ({
    ...t,
    ord: i,
    qfmt: rewriteRefs(t.qfmt, removed, renames),
    afmt: rewriteRefs(t.afmt, removed, renames),
    bqfmt: rewriteRefs(t.bqfmt, removed, renames),
    bafmt: rewriteRefs(t.bafmt, removed, renames),
  }));
  checkTemplates(tmpls);

  const notetype: Notetype = {
    ...(input as unknown as Notetype),
    id: stored.id,
    type: stored.type,
    mod: stored.mod,
    name: input.name.trim(),
    flds: input.flds.map((f, i) => ({ ...f, ord: i })),
    tmpls,
  };
  const schemaChanged = fieldsMoved || templatesMoved;

  // Notes and cards of the type.
  const notes = await reader.getAllFromIndex('notes', 'mid', stored.id);
  const cardsByNote = await cardsOfNotes<Card>(
    db,
    notes.map((n) => n.id),
  );
  const config = (await reader.get('meta', 'config'))?.value as CollectionConfig | undefined;
  const newOrdOf = new Map<number, number>();
  templateSource.forEach((ord, i) => {
    if (ord !== null) newOrdOf.set(ord, i);
  });

  const rewriteNotes = fieldsMoved || notetype.sortf !== stored.sortf;
  const plan: Plan = {
    notetype,
    schemaChanged,
    notes: [],
    remapped: [],
    deleted: [],
    added: [],
    notesBefore: new Map(),
  };
  for (const [i, note] of notes.entries()) {
    const fields = fieldsMoved ? fieldSource.map((ord) => (ord === null ? '' : (note.fields[ord] ?? ''))) : note.fields;
    if (rewriteNotes) {
      plan.notes.push({ ...note, fields, ...(await deriveFields(fields, notetype)) });
      plan.notesBefore.set(note.id, note);
    }
    const cards = cardsByNote[i] ?? [];
    const kept: Card[] = [];
    for (const card of cards) {
      const ord = stored.type === 1 ? card.ord : newOrdOf.get(card.ord);
      if (ord === undefined) {
        plan.deleted.push(card);
      } else {
        if (ord !== card.ord) plan.remapped.push({ ...card, ord });
        kept.push({ ...card, ord });
      }
    }
    if (cards.length > 0 && kept.length === 0) {
      throw invalid(
        'tmpls',
        `Deleting the card types would leave a note without cards (${stripHtml(note.fields[0] ?? '')})`,
        'noteWithoutCards',
      );
    }
    const have = new Set(kept.map((card) => card.ord));
    const first = [...kept].sort(byOrd)[0];
    const home = first ? (first.odid !== 0 ? first.odid : first.did) : (config?.curDeck ?? 1);
    const missing = generateCards(notetype, fields, home).cards.filter((card) => !have.has(card.ord));
    if (missing.length > 0) plan.added.push({ nid: note.id, cards: missing });
  }
  return plan;
}

/** notetypes.save (API-006): returns {schemaChanged, cardsAdded}. */
export async function saveNotetype(
  services: WorkerServices,
  input: NotetypeInput,
  env: NotetypesEnv = deviceEnv,
): Promise<SaveNotetypeResult> {
  const plan = await planSave(services, input);
  const db = await collectionDb(services);
  const nowMs = env.now();
  const cardsAdded = plan.added.reduce((sum, entry) => sum + entry.cards.length, 0);
  return runCommand(db, SAVE_STORES, services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    const stored = await requireNotetype(repo, plan.notetype.id);
    const unchanged =
      !plan.schemaChanged &&
      cardsAdded === 0 &&
      plan.notes.length === 0 &&
      sameValue({ ...stored, mod: 0 }, { ...plan.notetype, mod: 0 });
    if (unchanged) return { schemaChanged: false, cardsAdded: 0 };
    undo.before('notetypes', stored.id, stored);
    await repo.save('notetypes', plan.notetype, nowMs);
    for (const note of plan.notes) {
      undo.before('notes', note.id, plan.notesBefore.get(note.id));
      await repo.save('notes', note, nowMs);
    }
    for (const card of plan.deleted) await repo.delete('cards', card.id);
    for (const card of plan.remapped) await repo.save('cards', card, nowMs);
    if (cardsAdded > 0) {
      const record = await repo.get('meta', 'config');
      if (!record) throw new RecallError('NOT_FOUND', 'The collection has no config record');
      undo.before('meta', 'config', record);
      const config = record.value as CollectionConfig;
      const ids = await repo.nextIds('cards', nowMs, cardsAdded);
      let next = 0;
      let position = config.nextPos;
      // One position per note, shared by its new cards (BR-062, D-42).
      for (const { nid, cards } of plan.added) {
        for (const { ord, did } of cards) {
          const id = ids[next++] ?? 0;
          undo.before('cards', id, null);
          await repo.save('cards', newCard(id, nid, ord, did, position), nowMs);
        }
        position += 1;
      }
      await repo.put('meta', { ...record, value: { ...config, nextPos: position } });
    }
    if (plan.schemaChanged) await clearUndo(repo);
    else await undo.commit(repo, 'notetypes.save', nowMs, { notetypeId: stored.id });
    return { schemaChanged: plan.schemaChanged, cardsAdded };
  });
}

function stockNotetype(name: string, nowMs: number): Notetype {
  const { notetypes } = stockCollection({ nowMs, timezoneOffset: 0, notetypeIds: [1, 2, 3, 4, 5] });
  const found = notetypes.find((nt) => nt.name === name);
  if (!found) throw invalid('stock', `There is no stock note type “${name}”`);
  return found;
}

function uniqueName(base: string, taken: ReadonlySet<string>): string {
  let name = `${base} copy`;
  for (let n = 2; taken.has(lower(name)); n += 1) name = `${base} copy ${String(n)}`;
  return name;
}

/** notetypes.clone (FR-036): a copy of a stock or an existing note type with a new id. */
export async function cloneNotetype(
  services: WorkerServices,
  source: CloneSource,
  name: string | undefined,
  env: NotetypesEnv = deviceEnv,
): Promise<Notetype> {
  if (name !== undefined && name.trim() === '') throw invalid('name', 'The note type name is empty');
  const db = await collectionDb(services);
  const nowMs = env.now();
  const base =
    'stock' in source ? stockNotetype(source.stock, nowMs) : await requireNotetype(createReader(db), source.notetypeId);
  return runCommand(db, ['notetypes', 'undo'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    const taken = new Set((await repo.getAll('notetypes')).map((nt) => lower(nt.name)));
    const [id = nowMs] = await repo.nextIds('notetypes', nowMs);
    const copy: Notetype = { ...structuredClone(base), id, name: name?.trim() ?? uniqueName(base.name, taken) };
    const undo = createUndoLog();
    undo.before('notetypes', id, null);
    const saved = await repo.save('notetypes', copy, nowMs);
    await undo.commit(repo, 'notetypes.clone', nowMs, { notetypeId: id });
    return saved;
  });
}

/** notetypes.delete: the type with its notes and cards, after a backup (FR-117); never the last one. */
export async function deleteNotetype(ctx: MethodContext, id: number): Promise<{ notes: number; cards: number }> {
  const db = await collectionDb(ctx.services);
  const reader = createReader(db);
  await requireNotetype(reader, id);
  if ((await reader.count('notetypes')) <= 1) throw invalid('notetypeId', 'The last note type cannot be deleted');
  await backupBeforeDestructive(ctx);
  return runCommand(db, ['notetypes', 'notes', 'cards', 'meta', 'undo'], ctx.services.lock, async (tx) => {
    const repo = createRepo(tx);
    await requireNotetype(repo, id);
    let notes = 0;
    let cards = 0;
    for (const note of await repo.getAllFromIndex('notes', 'mid', id)) {
      for (const card of await repo.getAllFromIndex('cards', 'nid', note.id)) {
        await repo.delete('cards', card.id);
        cards += 1;
      }
      await repo.delete('notes', note.id);
      notes += 1;
    }
    await repo.delete('notetypes', id);
    const record = await repo.get('meta', 'config');
    const config = record?.value as CollectionConfig | undefined;
    if (record && config?.curModel === id) {
      const [other] = await repo.getAll('notetypes', null, 1);
      await repo.put('meta', { ...record, value: { ...config, curModel: other?.id ?? 0 } });
    }
    await clearUndo(repo);
    return { notes, cards };
  });
}
