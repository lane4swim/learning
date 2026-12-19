// collection.wipe (API-026): removes all local data of the app. Writer only. Closes this worker's
// connection, forgets the active database (so no later call reopens or recreates it), deletes the
// databases and the user-data caches. The page then clears the app's localStorage entries and
// reloads; the app starts empty with the welcome card.
import type { MethodContext } from '../rpc/types';
import { deleteRecallDatabases, deleteUserCaches } from '../store/wipe';
import { closeCollectionDb } from './collection';

export interface WipeResult {
  databases: string[];
  caches: string[];
}

export async function wipeAll(ctx: MethodContext): Promise<WipeResult> {
  ctx.services.lock.assertWriter();
  const active = ctx.services.activeDatabase;
  closeCollectionDb();
  ctx.services.activeDatabase = null;
  const databases = await deleteRecallDatabases(active);
  const caches = await deleteUserCaches();
  return { databases, caches };
}
