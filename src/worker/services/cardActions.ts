// Card and note actions (API-013; FR-074 bury, FR-075 suspend, FR-076 flag, FR-080 mark). Each
// call is one command over cards, notes and the undo store (§8.4.3 rule 1): it records the
// records it changes in an undo entry (§11.3) labelled with the method name. A call that changes
// nothing writes no undo entry.
import type { Card, Note } from '../../domain/model/types';
import { RecallError } from '../../shared/errors';
import type { WorkerServices } from '../rpc/types';
import type { Repo } from '../store/repo';
import { createRepo } from '../store/repo';
import { runCommand } from '../store/tx';
import { collectionDb, deviceEnv, type CollectionEnv } from './collection';
import { createUndoLog, type UndoLog } from './undoLog';

export const MARKED_TAG = 'marked';

/** The cards of one card, or of every card of one note. */
export type ActionTarget = { cardId: number } | { noteId: number };

export interface ActionResult {
  /** Records changed (cards, or notes for mark). */
  changed: number;
}

type ActionEnv = Pick<CollectionEnv, 'now'>;

const ACTION_STORES = ['cards', 'notes', 'undo'];

/** Epoch seconds are above this; day numbers and positions are below (spec §11.1). */
const EPOCH_SECONDS_THRESHOLD = 1_000_000_000;

/** The low three bits of `flags` hold the flag (0 none, 1–7 red … purple), as in Anki. */
const FLAG_MASK = 0b111;

/**
 * The active queue of a card that is no longer suspended or buried (spec §11.1): type 0 → 0;
 * type 1/3 → 1 when `due` is epoch seconds (intraday learning), else 3 (interday); type 2 → 2.
 */
export function restoreQueue(card: Pick<Card, 'type' | 'due'>): 0 | 1 | 2 | 3 {
  if (card.type === 0) return 0;
  if (card.type === 2) return 2;
  return card.due > EPOCH_SECONDS_THRESHOLD ? 1 : 3;
}

async function targetCards(repo: Repo, target: ActionTarget): Promise<Card[]> {
  if ('cardId' in target) {
    const card = await repo.get('cards', target.cardId);
    if (!card) throw new RecallError('NOT_FOUND', `Card ${String(target.cardId)} does not exist`);
    return [card];
  }
  const cards = await repo.getAllFromIndex('cards', 'nid', target.noteId);
  if (cards.length === 0 && !(await repo.get('notes', target.noteId))) {
    throw new RecallError('NOT_FOUND', `Note ${String(target.noteId)} does not exist`);
  }
  return cards;
}

async function targetNote(repo: Repo, target: ActionTarget): Promise<Note> {
  let noteId: number;
  if ('cardId' in target) {
    const card = await repo.get('cards', target.cardId);
    if (!card) throw new RecallError('NOT_FOUND', `Card ${String(target.cardId)} does not exist`);
    noteId = card.nid;
  } else {
    noteId = target.noteId;
  }
  const note = await repo.get('notes', noteId);
  if (!note) throw new RecallError('NOT_FOUND', `Note ${String(noteId)} does not exist`);
  return note;
}

function undoExtra(target: ActionTarget): Record<string, unknown> {
  return 'cardId' in target ? { cardId: target.cardId } : { noteId: target.noteId };
}

/** Runs one card command: `change` returns the new card, or null to leave it as it is. */
async function changeCards(
  services: WorkerServices,
  target: ActionTarget,
  label: string,
  env: ActionEnv,
  change: (card: Card) => Card | null,
): Promise<ActionResult> {
  const db = await collectionDb(services);
  const nowMs = env.now();
  return runCommand(db, ACTION_STORES, services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    let changed = 0;
    for (const card of await targetCards(repo, target)) {
      const next = change(card);
      if (!next) continue;
      undo.before('cards', card.id, card);
      await repo.save('cards', next, nowMs);
      changed += 1;
    }
    await commitIfChanged(repo, undo, changed, label, nowMs, target);
    return { changed };
  });
}

async function commitIfChanged(
  repo: Repo,
  undo: UndoLog,
  changed: number,
  label: string,
  nowMs: number,
  target: ActionTarget,
): Promise<void> {
  if (changed > 0) await undo.commit(repo, label, nowMs, undoExtra(target));
}

/**
 * study.bury (FR-074): `bury` puts active cards into the manually buried queue (−3) until the
 * next day; suspended cards stay suspended. `bury: false` unburies (−2 and −3) by §11.1.
 */
export function buryCards(
  services: WorkerServices,
  target: ActionTarget,
  bury = true,
  env: ActionEnv = deviceEnv,
): Promise<ActionResult> {
  return bury
    ? changeCards(services, target, 'study.bury', env, (card) => (card.queue >= 0 ? { ...card, queue: -3 } : null))
    : changeCards(services, target, 'study.unbury', env, (card) =>
        card.queue === -2 || card.queue === -3 ? { ...card, queue: restoreQueue(card) } : null,
      );
}

/**
 * study.suspend (FR-075): `suspend` sets the queue to −1 (buried cards too); `suspend: false`
 * unsuspends by §11.1.
 */
export function suspendCards(
  services: WorkerServices,
  target: ActionTarget,
  suspend = true,
  env: ActionEnv = deviceEnv,
): Promise<ActionResult> {
  return suspend
    ? changeCards(services, target, 'study.suspend', env, (card) => (card.queue !== -1 ? { ...card, queue: -1 } : null))
    : changeCards(services, target, 'study.unsuspend', env, (card) =>
        card.queue === -1 ? { ...card, queue: restoreQueue(card) } : null,
      );
}

/** study.flag (FR-076): flag 1–7 (red, orange, green, blue, pink, turquoise, purple), 0 removes it. */
export function flagCards(
  services: WorkerServices,
  target: ActionTarget,
  flag: number,
  env: ActionEnv = deviceEnv,
): Promise<ActionResult> {
  if (!Number.isInteger(flag) || flag < 0 || flag > 7) {
    throw new RecallError('VALIDATION', 'flag must be an integer from 0 to 7', { field: 'flag' });
  }
  return changeCards(services, target, 'study.flag', env, (card) => {
    const flags = (card.flags & ~FLAG_MASK) | flag;
    return flags === card.flags ? null : { ...card, flags };
  });
}

/** study.mark (FR-080): adds the tag `marked` to the note; `mark: false` removes it. */
export async function markNotes(
  services: WorkerServices,
  target: ActionTarget,
  mark = true,
  env: ActionEnv = deviceEnv,
): Promise<ActionResult> {
  const db = await collectionDb(services);
  const nowMs = env.now();
  const label = mark ? 'study.mark' : 'study.unmark';
  return runCommand(db, ACTION_STORES, services.lock, async (tx) => {
    const repo = createRepo(tx);
    const undo = createUndoLog();
    const note = await targetNote(repo, target);
    const isMarked = (tag: string): boolean => tag.toLowerCase() === MARKED_TAG;
    const has = note.tags.some(isMarked);
    let changed = 0;
    if (mark !== has) {
      const tags = mark ? [...note.tags, MARKED_TAG] : note.tags.filter((tag) => !isMarked(tag));
      undo.before('notes', note.id, note);
      await repo.save('notes', { ...note, tags }, nowMs);
      changed = 1;
    }
    await commitIfChanged(repo, undo, changed, label, nowMs, target);
    return { changed };
  });
}
