// browse.bulk findReplace {find, replace, regex?, matchCase?, fields?} (FR-100): replaces text in
// the fields of the selected notes (the notes of selected cards in card mode), as Anki's Find and
// Replace does. `find` is literal unless `regex` is set (JavaScript syntax; `$1` in `replace`
// refers to groups); case is ignored unless `matchCase`; `fields` names the fields to search (by
// name, in every note type of the selection), all fields when absent. The field HTML is searched
// as stored. Changed notes get their derived fields recomputed, and a template that becomes
// non-empty gets its card, as notes.update does. One undoable command.
import type { Card, CollectionConfig, MetaRecord, Note, Notetype } from '../../../../domain/model/types';
import { generateCards } from '../../../../domain/template/generate';
import { createReader, createRepo, type Reader } from '../../../store/repo';
import { BULK_CHUNK, runCommand } from '../../../store/tx';
import { collectionDb, deriveFields } from '../../collection';
import { createUndoLog } from '../../undoLog';
import { argsRecord, invalidArg, type BulkRun, type BulkSelection } from '../commands';

export const name = 'findReplace';

export interface FindReplaceArgs {
  pattern: RegExp;
  replace: string;
  fields: string[] | null;
}

function flag(record: Record<string, unknown>, key: string): boolean {
  const value = record[key];
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw invalidArg(key, `${key} must be true or false`);
  return value;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function validate(args: unknown): FindReplaceArgs {
  const record = argsRecord(args);
  const { find, replace, fields } = record;
  if (typeof find !== 'string' || find === '') throw invalidArg('find', 'find must be a non-empty string');
  if (typeof replace !== 'string') throw invalidArg('replace', 'replace must be a string');
  const regex = flag(record, 'regex');
  const matchCase = flag(record, 'matchCase');
  let list: string[] | null = null;
  if (fields !== undefined && fields !== null) {
    if (!Array.isArray(fields) || fields.length === 0 || !fields.every((f) => typeof f === 'string')) {
      throw invalidArg('fields', 'fields must be a non-empty array of field names');
    }
    list = fields;
  }
  let pattern: RegExp;
  try {
    pattern = new RegExp(regex ? find : escapeRegex(find), matchCase ? 'g' : 'gi');
  } catch (error) {
    throw invalidArg('find', `invalid regular expression: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { pattern, replace: regex ? replace : replace.replace(/\$/g, '$$$$'), fields: list };
}

async function noteIds(reader: Reader, selection: BulkSelection): Promise<number[]> {
  if (selection.mode === 'notes') return [...new Set(selection.ids)];
  const out = new Set<number>();
  for (const id of selection.ids) {
    const card: Card | undefined = await reader.get('cards', id);
    if (card) out.add(card.nid);
  }
  return [...out];
}

interface Change {
  note: Note;
  notetype: Notetype;
  fields: string[];
  derived: Awaited<ReturnType<typeof deriveFields>>;
}

const sameFields = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

function replaced(note: Note, notetype: Notetype, args: FindReplaceArgs): string[] | null {
  const chosen = new Set(
    notetype.flds.filter((f) => args.fields === null || args.fields.includes(f.name)).map((f) => f.ord),
  );
  const fields = note.fields.map((value, ord) => (chosen.has(ord) ? value.replace(args.pattern, args.replace) : value));
  return sameFields(fields, note.fields) ? null : fields;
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

/** The deck new cards of an existing note go to: the home deck of its lowest-ord card. */
function homeDeck(cards: readonly Card[], fallback: number): number {
  const first = [...cards].sort((a, b) => a.ord - b.ord)[0];
  if (!first) return fallback;
  return first.odid !== 0 ? first.odid : first.did;
}

export async function run(bulk: BulkRun, args: FindReplaceArgs): Promise<number> {
  const { ctx, nowMs } = bulk;
  const db = await collectionDb(ctx.services);
  const reader = createReader(db);
  const ids = await noteIds(reader, bulk.selection);

  // Read and replace before the command: hashing for the derived fields is async (§8.4.3).
  const notetypes = new Map<number, Notetype | undefined>();
  const changes: Change[] = [];
  for (let start = 0; start < ids.length; start += BULK_CHUNK) {
    ctx.throwIfCancelled();
    ctx.progress({ phase: 'findReplace', done: start, total: ids.length });
    for (const id of ids.slice(start, start + BULK_CHUNK)) {
      const note: Note | undefined = await reader.get('notes', id);
      if (!note) continue;
      if (!notetypes.has(note.mid)) notetypes.set(note.mid, await reader.get('notetypes', note.mid));
      const notetype = notetypes.get(note.mid);
      if (!notetype) continue;
      const fields = replaced(note, notetype, args);
      if (fields) changes.push({ note, notetype, fields, derived: await deriveFields(fields, notetype) });
    }
  }
  if (changes.length === 0) return 0;
  ctx.throwIfCancelled();

  return runCommand(db, ['notes', 'cards', 'meta', 'undo'], ctx.services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    const meta: MetaRecord | undefined = await repo.get('meta', 'config');
    const config = meta?.value as CollectionConfig | undefined;
    let nextPos = config?.nextPos ?? 0;
    let changed = 0;
    for (const { note: read, notetype, fields, derived } of changes) {
      const note = await repo.get('notes', read.id);
      // A note edited since it was read keeps its current text.
      if (!note || !sameFields(note.fields, read.fields)) continue;
      undo.before('notes', note.id, note);
      await repo.save('notes', { ...note, fields, ...derived }, nowMs);
      changed += 1;

      const cards = await repo.getAllFromIndex('cards', 'nid', note.id);
      const have = new Set(cards.map((card) => card.ord));
      const missing = generateCards(notetype, fields, homeDeck(cards, config?.curDeck ?? 1)).cards.filter(
        (card) => !have.has(card.ord),
      );
      if (missing.length === 0) continue;
      const cardIds = await repo.nextIds('cards', nowMs, missing.length);
      for (const [i, { ord, did }] of missing.entries()) {
        const id = cardIds[i] ?? 0;
        undo.before('cards', id, null);
        await repo.save('cards', newCard(id, note.id, ord, did, nextPos), nowMs);
      }
      nextPos += 1;
    }
    if (meta && config && nextPos !== config.nextPos) {
      undo.before('meta', 'config', meta);
      await repo.put('meta', { ...meta, value: { ...config, nextPos } });
    }
    if (changed > 0) {
      await undo.commit(repo, `browse.${bulk.name}`, nowMs, { action: bulk.name, mode: bulk.selection.mode, changed });
    }
    return changed;
  });
}
