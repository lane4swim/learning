// Shared parts of the browse.bulk actions (API-017, FR-099): the records of a selection, one
// command over them with an undo entry labelled `browse.<action>` (§11.3), and argument checks.
// Every action is one readwrite transaction (§8.4.3); a run that changes nothing writes nothing.
import type { Card, Note } from '../../../domain/model/types';
import { normaliseTags } from '../../../domain/model/tags';
import { RecallError } from '../../../shared/errors';
import type { MethodContext } from '../../rpc/types';
import { createRepo, type Repo } from '../../store/repo';
import { runCommand } from '../../store/tx';
import { collectionDb } from '../collection';
import { createUndoLog, type UndoLog } from '../undoLog';

export type BulkMode = 'cards' | 'notes';

/** Card ids (mode cards) or note ids (mode notes). */
export interface BulkSelection {
  mode: BulkMode;
  ids: readonly number[];
}

export interface BulkRun {
  ctx: MethodContext;
  selection: BulkSelection;
  /** The action's registered name, for the undo label. */
  name: string;
  nowMs: number;
}

/** What each file in ./actions/ exports. */
export interface BulkAction<A = unknown> {
  name: string;
  /** Checks the arguments before anything is read; throws VALIDATION with `field: 'args.<name>'`. */
  validate(args: unknown): A;
  /** Runs one command and returns the number of records it changed. */
  run(run: BulkRun, args: A): Promise<number>;
}

const STORES = ['cards', 'notes', 'decks', 'undo'];

export function invalidArg(name: string, message: string): RecallError {
  return new RecallError('VALIDATION', `browse.bulk: ${message}`, { field: `args.${name}` });
}

/** The arguments as an object; absent arguments are an empty object. */
export function argsRecord(args: unknown): Record<string, unknown> {
  if (args === undefined || args === null) return {};
  if (typeof args !== 'object' || Array.isArray(args)) {
    throw new RecallError('VALIDATION', 'browse.bulk: args must be an object', { field: 'args' });
  }
  return args as Record<string, unknown>;
}

/** No arguments (or an empty object). */
export function noArgs(args: unknown): null {
  argsRecord(args);
  return null;
}

/** `tags`: a string of space-separated tags or an array of them; at least one tag. */
export function tagsArg(args: unknown): string[] {
  const { tags } = argsRecord(args);
  const valid = typeof tags === 'string' || (Array.isArray(tags) && tags.every((tag) => typeof tag === 'string'));
  if (!valid) throw invalidArg('tags', 'tags must be a string or an array of strings');
  const list = normaliseTags(tags);
  if (list.length === 0) throw invalidArg('tags', 'give at least one tag');
  return list;
}

/** The cards of the selection, each once, in selection order. */
export async function selectedCards(repo: Repo, selection: BulkSelection): Promise<Card[]> {
  const out = new Map<number, Card>();
  for (const id of selection.ids) {
    if (selection.mode === 'cards') {
      const card = await repo.get('cards', id);
      if (card) out.set(card.id, card);
    } else {
      for (const card of await repo.getAllFromIndex('cards', 'nid', id)) out.set(card.id, card);
    }
  }
  return [...out.values()];
}

/** The note ids of the selection (the notes of selected cards), each once. */
export async function selectedNoteIds(repo: Repo, selection: BulkSelection): Promise<number[]> {
  if (selection.mode === 'notes') return [...new Set(selection.ids)];
  const out = new Set<number>();
  for (const id of selection.ids) {
    const card = await repo.get('cards', id);
    if (card) out.add(card.nid);
  }
  return [...out];
}

/** One command: `body` changes records, logs them in `undo` and returns how many it changed. */
export async function command(run: BulkRun, body: (repo: Repo, undo: UndoLog) => Promise<number>): Promise<number> {
  const { ctx, nowMs } = run;
  const db = await collectionDb(ctx.services);
  return runCommand(db, STORES, ctx.services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    const changed = await body(repo, undo);
    if (changed > 0) {
      await undo.commit(repo, `browse.${run.name}`, nowMs, { action: run.name, mode: run.selection.mode, changed });
    }
    return changed;
  });
}

/** Changes the selected cards: `change` returns the new card, or null to keep it. */
export function changeCards(run: BulkRun, change: (card: Card) => Card | null, check?: (repo: Repo) => Promise<void>) {
  return command(run, async (repo, undo) => {
    await check?.(repo);
    let changed = 0;
    for (const card of await selectedCards(repo, run.selection)) {
      const next = change(card);
      if (!next) continue;
      undo.before('cards', card.id, card);
      await repo.save('cards', next, run.nowMs);
      changed += 1;
    }
    return changed;
  });
}

/** Changes the notes of the selection: `change` returns the new note, or null to keep it. */
export function changeNotes(run: BulkRun, change: (note: Note) => Note | null) {
  return command(run, async (repo, undo) => {
    let changed = 0;
    for (const id of await selectedNoteIds(repo, run.selection)) {
      const note = await repo.get('notes', id);
      if (!note) continue;
      const next = change(note);
      if (!next) continue;
      undo.before('notes', note.id, note);
      await repo.save('notes', next, run.nowMs);
      changed += 1;
    }
    return changed;
  });
}
