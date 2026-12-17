// TC-130: collection.open creates the stock collection once (plan IU-006, FR-002, API-001),
// plus the connection helper and the note-write helper of src/worker/services/collection.ts.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Notetype } from '../../../src/domain/model/types';
import { RecallError } from '../../../src/shared/errors';
import { methods } from '../../../src/worker/rpc/methods/collection';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb, deriveFields, newNoteGuid } from '../../../src/worker/services/collection';
import type { LockState } from '../../../src/shared/rpc';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { CSUM, SEARCH_TEXT } from '../../scenarios/model/tables';

const NAME = 'recall-tc130';
const STORES = ['meta', 'decks', 'presets', 'notetypes', 'notes', 'cards', 'revlog', 'dailyStats', 'media', 'undo'];

function servicesFor(state: LockState, activeDatabase: string | null = NAME): WorkerServices {
  const lock = {
    state,
    assertWriter() {
      if (state !== 'writer') throw new RecallError('DB_LOCKED_ELSEWHERE', 'read-only');
    },
  };
  return { lock, activeDatabase } as unknown as WorkerServices;
}

function ctx(services: WorkerServices): MethodContext {
  return {
    services,
    signal: new AbortController().signal,
    progress: () => undefined,
    throwIfCancelled: () => undefined,
  };
}

const open = methods['collection.open'];
function callOpen(services: WorkerServices, params: unknown = {}): Promise<unknown> {
  if (!open) throw new Error('collection.open is not registered');
  // A synchronous throw (VALIDATION) becomes a rejection, as in the dispatcher.
  return Promise.resolve().then(() => open(params, ctx(services)));
}

async function dump(): Promise<Record<string, unknown[]>> {
  const db = await prepareCollection(NAME);
  const out: Record<string, unknown[]> = {};
  for (const store of STORES) out[store] = await db.getAll(store);
  db.close();
  return out;
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  (await prepareCollection(NAME)).close(); // what the writer does at startup
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-130 collection.open', () => {
  it('creates the stock collection on the first call and nothing on the second', async () => {
    const services = servicesFor('writer');
    const first = await callOpen(services);
    expect(first).toEqual({ created: true, stats: { decks: 1, notetypes: 5, notes: 0, cards: 0 } });

    const after = await dump();
    const meta = Object.fromEntries(
      (after.meta as Array<{ key: string; value: unknown }>).map((r) => [r.key, r.value]),
    );
    expect(meta.config).toMatchObject({ curDeck: 1, nextPos: 1, rollover: 4, crt: expect.any(Number) as number });
    expect(meta.settings).toEqual({});
    expect(meta.collectionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(after.decks).toMatchObject([{ id: 1, name: 'Default', conf: 1 }]);
    expect(after.presets).toMatchObject([{ id: 1, name: 'Default' }]);
    expect((after.notetypes as Notetype[]).map((n) => n.name)).toEqual([
      'Basic',
      'Basic (and reversed card)',
      'Basic (optional reversed card)',
      'Basic (type in the answer)',
      'Cloze',
    ]);
    const basic = (after.notetypes as Notetype[])[0];
    expect((meta.config as { curModel: number }).curModel).toBe(basic?.id);
    for (const store of ['notes', 'cards', 'revlog', 'dailyStats', 'media', 'undo']) expect(after[store]).toEqual([]);

    const second = await callOpen(services);
    expect(second).toEqual({ created: false, stats: { decks: 1, notetypes: 5, notes: 0, cards: 0 } });
    expect(await dump()).toEqual(after);
  });

  it('refuses to create the collection in a read-only instance and writes nothing', async () => {
    const before = await dump();
    await expect(callOpen(servicesFor('read-only'))).rejects.toMatchObject({ code: 'DB_LOCKED_ELSEWHERE' });
    expect(await dump()).toEqual(before);
  });

  it('opens an existing collection in a read-only instance', async () => {
    await callOpen(servicesFor('writer'));
    closeCollectionDb();
    expect(await callOpen(servicesFor('read-only'))).toMatchObject({ created: false });
  });

  it('accepts {} and undefined and rejects other params with VALIDATION', async () => {
    const services = servicesFor('writer');
    expect(await callOpen(services, undefined)).toMatchObject({ created: true });
    for (const bad of [{ force: true }, [], 'x', 1, null]) {
      await expect(callOpen(services, bad)).rejects.toMatchObject({ code: 'VALIDATION' });
    }
  });

  it('fails with INTERNAL when there is no active database', async () => {
    await expect(callOpen(servicesFor('writer', null))).rejects.toMatchObject({ code: 'INTERNAL' });
  });
});

describe('connection helper', () => {
  it('reuses one connection and reopens after it closed itself', async () => {
    const services = servicesFor('writer');
    const a = await collectionDb(services);
    expect(await collectionDb(services)).toBe(a);

    // Another tab deletes the database (e.g. after a restore): the connection closes itself.
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase(NAME);
      req.onsuccess = () => {
        resolve();
      };
      req.onerror = () => {
        reject(new Error('delete failed'));
      };
    });
    const b = await collectionDb(services);
    expect(b).not.toBe(a);
    expect(b.objectStoreNames.contains('notes')).toBe(true);
  });

  it('opens the new database when the active database changes', async () => {
    const services = servicesFor('writer');
    const a = await collectionDb(services);
    services.activeDatabase = 'recall-other';
    const b = await collectionDb(services);
    expect(b).not.toBe(a);
    expect(b.name).toBe('recall-other');
  });
});

describe('note-write helper', () => {
  it('derives sfld, csum and searchText with Web Crypto, matching the scenario tables', async () => {
    for (const row of CSUM) expect((await deriveFields([row.field, 'x'], { sortf: 0 })).csum).toBe(row.csum);
    for (const row of SEARCH_TEXT)
      expect((await deriveFields(row.fields, { sortf: 0 })).searchText).toBe(row.searchText);
    expect((await deriveFields(['x', '42'], { sortf: 1 })).sfld).toBe(42);
  });

  it('creates 10-character guids', () => {
    expect(newNoteGuid()).toHaveLength(10);
    expect(newNoteGuid()).not.toBe(newNoteGuid());
  });
});
