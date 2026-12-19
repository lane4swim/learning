// Shared setup for the notes integration tests (plan IU-041).
import type { Card, Note, Notetype } from '../../../src/domain/model/types';
import type { MethodContext } from '../../../src/worker/rpc/types';
import { methods } from '../../../src/worker/rpc/methods/notes';
import { collectionDb } from '../../../src/worker/services/collection';
import { createReader, createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';
import type { WorkerServices } from '../../../src/worker/rpc/types';

export function call(services: WorkerServices, method: string, params: unknown): Promise<unknown> {
  const fn = methods[method];
  if (!fn) throw new Error(`method ${method} missing`);
  // Like the dispatcher: a synchronous throw becomes a rejection.
  return new Promise((resolve) => {
    resolve(fn(params, { services } as MethodContext));
  });
}

export async function all(services: WorkerServices): Promise<{ notes: Note[]; cards: Card[] }> {
  const reader = createReader(await collectionDb(services));
  return { notes: await reader.getAll('notes'), cards: await reader.getAll('cards') };
}

export async function putNotetype(services: WorkerServices, notetype: Notetype): Promise<void> {
  const db = await collectionDb(services);
  await runCommand(db, ['notetypes'], services.lock, async (tx) => {
    await createRepo(tx).put('notetypes', notetype);
  });
}
