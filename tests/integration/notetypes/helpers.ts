// Shared setup for the note type integration tests (plan IU-043).
import type { Card, Note, Notetype } from '../../../src/domain/model/types';
import { methods } from '../../../src/worker/rpc/methods/notetypes';
import { methods as noteMethods } from '../../../src/worker/rpc/methods/notes';
import { methods as undoMethods } from '../../../src/worker/rpc/methods/undo';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { collectionDb } from '../../../src/worker/services/collection';
import { createReader } from '../../../src/worker/store/repo';

export function call<T = unknown>(
  services: WorkerServices,
  method: string,
  params?: unknown,
  ctx?: MethodContext,
): Promise<T> {
  const fn = methods[method] ?? noteMethods[method] ?? undoMethods[method];
  if (!fn) throw new Error(`method ${method} missing`);
  return new Promise<T>((resolve) => {
    resolve(fn(params, ctx ?? ({ services } as MethodContext)) as T);
  });
}

export async function stockType(services: WorkerServices, name: string): Promise<Notetype> {
  const types = await createReader(await collectionDb(services)).getAll('notetypes');
  const found = types.find((t) => t.name === name);
  if (!found) throw new Error(`note type ${name} missing`);
  return found;
}

export async function addNote(services: WorkerServices, mid: number, fields: string[], deckId = 1): Promise<number> {
  const result = await call<{ noteId: number }>(services, 'notes.add', { notetypeId: mid, deckId, fields, tags: [] });
  return result.noteId;
}

export async function records(
  services: WorkerServices,
): Promise<{ notes: Note[]; cards: Card[]; notetypes: Notetype[] }> {
  const reader = createReader(await collectionDb(services));
  return {
    notes: await reader.getAll('notes'),
    cards: await reader.getAll('cards'),
    notetypes: await reader.getAll('notetypes'),
  };
}

export async function noteOf(services: WorkerServices, id: number): Promise<Note> {
  const note = (await records(services)).notes.find((n) => n.id === id);
  if (!note) throw new Error(`note ${String(id)} missing`);
  return note;
}

export async function cardsOf(services: WorkerServices, nid: number): Promise<Card[]> {
  return (await records(services)).cards.filter((c) => c.nid === nid).sort((a, b) => a.ord - b.ord);
}
