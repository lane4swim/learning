// browse.bulk delete (FR-099, FR-117): deletes the notes of the selection with all their cards (in
// card mode, the notes of the selected cards, as Anki's Browser does); the revlog stays. A
// pre-bulk backup runs first (D-48); the deletion itself is one undoable command.
import { backupBeforeDestructive } from '../../autoBackup';
import { command, noArgs, selectedNoteIds, type BulkRun } from '../commands';

export const name = 'delete';
export const validate = noArgs;

export async function run(bulk: BulkRun): Promise<number> {
  await backupBeforeDestructive(bulk.ctx);
  bulk.ctx.throwIfCancelled();
  return command(bulk, async (repo, undo) => {
    let deleted = 0;
    for (const id of await selectedNoteIds(repo, bulk.selection)) {
      const note = await repo.get('notes', id);
      if (!note) continue;
      for (const card of await repo.getAllFromIndex('cards', 'nid', id)) {
        undo.before('cards', card.id, card);
        await repo.delete('cards', card.id);
      }
      undo.before('notes', id, note);
      await repo.delete('notes', id);
      deleted += 1;
    }
    return deleted;
  });
}
