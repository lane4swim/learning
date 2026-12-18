// Shared setup for the deck integration tests (plan IU-040): a fresh collection under
// fake-indexeddb and a way to call the decks RPC methods as the worker would.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { Card, CollectionConfig, Deck, Note, Preset } from '../../../src/domain/model/types';
import { dayNumber } from '../../../src/domain/scheduler/day';
import { methods } from '../../../src/worker/rpc/methods/decks';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { collectionDb, openCollection } from '../../../src/worker/services/collection';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { createReader, createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';

export const CREATED = Date.UTC(2027, 0, 10, 12, 0, 0);
export const NOW = CREATED + 20 * 86_400_000;

export function servicesFor(name: string): WorkerServices {
  return {
    lock: { state: 'writer', assertWriter: () => undefined },
    activeDatabase: name,
  } as unknown as WorkerServices;
}

export async function freshCollection(services: WorkerServices): Promise<number> {
  globalThis.indexedDB = new IDBFactory();
  const name = services.activeDatabase ?? '';
  (await prepareCollection(name)).close();
  await openCollection(services, { now: () => CREATED, timezoneOffset: () => 0, randomUUID: () => 'id' });
  const db = await collectionDb(services);
  const config = ((await db.get('meta', 'config')) as { value: CollectionConfig }).value;
  return dayNumber(config, NOW, 0);
}

export async function seed(
  services: WorkerServices,
  data: { decks?: Deck[]; presets?: Preset[]; cards?: Card[]; notes?: Note[] },
): Promise<void> {
  const db = await collectionDb(services);
  await runCommand(db, ['decks', 'presets', 'cards', 'notes'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    for (const d of data.decks ?? []) await repo.put('decks', d);
    for (const p of data.presets ?? []) await repo.put('presets', p);
    for (const c of data.cards ?? []) await repo.put('cards', c);
    for (const n of data.notes ?? []) await repo.put('notes', n);
  });
}

export async function all<S extends 'decks' | 'cards' | 'notes' | 'revlog'>(services: WorkerServices, store: S) {
  return createReader(await collectionDb(services)).getAll(store);
}

export function caller(services: WorkerServices) {
  const ctx: MethodContext = {
    services,
    signal: new AbortController().signal,
    progress: () => undefined,
    throwIfCancelled: () => undefined,
  };
  return <T = unknown>(method: string, params?: unknown): Promise<T> => {
    const fn = methods[method];
    if (!fn) return Promise.reject(new Error(`${method} is not registered`));
    return Promise.resolve().then(() => fn(params, ctx) as T);
  };
}
