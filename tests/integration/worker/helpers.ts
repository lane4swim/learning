// Shared test helpers for the worker integration tests (fake-indexeddb under Node).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { WorkerToMain } from '../../../src/shared/rpc';

/** Gives every test a fresh, empty IndexedDB. idb resolves the global at call time. */
export function freshIndexedDb(): void {
  globalThis.indexedDB = new IDBFactory();
}

export async function databaseNames(): Promise<string[]> {
  const dbs = await indexedDB.databases();
  return dbs.map((d) => d.name ?? '').sort();
}

/** Collects worker → main messages and lets a test await a response by id. */
export function createInbox() {
  const messages: WorkerToMain[] = [];
  const waiters: Array<() => void> = [];
  return {
    messages,
    post(message: WorkerToMain): void {
      messages.push(message);
      for (const w of waiters.splice(0)) w();
    },
    async response(id: string): Promise<WorkerToMain> {
      for (;;) {
        const found = messages.find((m) => 'ok' in m && m.id === id);
        if (found) return found;
        await new Promise<void>((resolve) => waiters.push(resolve));
      }
    },
  };
}
