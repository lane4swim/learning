// TC-001: stores, key paths and indexes of a new collection database match spec §8.4.1.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { IDBPDatabase } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { SCHEMA_VERSION } from '../../../src/worker/store/schema';

interface IndexSpec {
  keyPath: string | string[];
  unique: boolean;
  multiEntry: boolean;
}
interface StoreSpec {
  keyPath: string | string[] | null;
  autoIncrement: boolean;
  indexes: Record<string, IndexSpec>;
}

const plain = (keyPath: string | string[]): IndexSpec => ({ keyPath, unique: false, multiEntry: false });

/** §8.4.1, transcribed. */
const EXPECTED: Record<string, StoreSpec> = {
  meta: { keyPath: 'key', autoIncrement: false, indexes: {} },
  decks: {
    keyPath: 'id',
    autoIncrement: false,
    indexes: { nameKey: { keyPath: 'nameKey', unique: true, multiEntry: false } },
  },
  presets: { keyPath: 'id', autoIncrement: false, indexes: {} },
  notetypes: { keyPath: 'id', autoIncrement: false, indexes: { name: plain('name') } },
  notes: {
    keyPath: 'id',
    autoIncrement: false,
    indexes: {
      guid: { keyPath: 'guid', unique: true, multiEntry: false },
      mid: plain('mid'),
      tags: { keyPath: 'tags', unique: false, multiEntry: true },
      dup: plain(['mid', 'csum']),
      mod: plain('mod'),
    },
  },
  cards: {
    keyPath: 'id',
    autoIncrement: false,
    indexes: {
      nid: plain('nid'),
      sched: plain(['did', 'queue', 'due']),
      queueDue: plain(['queue', 'due']),
      flags: plain('flags'),
      mod: plain('mod'),
    },
  },
  revlog: { keyPath: 'id', autoIncrement: false, indexes: { cid: plain('cid') } },
  dailyStats: { keyPath: ['day', 'did'], autoIncrement: false, indexes: { day: plain('day') } },
  media: { keyPath: 'name', autoIncrement: false, indexes: { sha1: plain('sha1') } },
  undo: { keyPath: 'seq', autoIncrement: true, indexes: {} },
};

function describeLayout(db: IDBPDatabase): Record<string, StoreSpec> {
  const names = [...db.objectStoreNames];
  const tx = db.transaction(names, 'readonly');
  const layout: Record<string, StoreSpec> = {};
  for (const name of names) {
    const store = tx.objectStore(name);
    const indexes: Record<string, IndexSpec> = {};
    for (const indexName of [...store.indexNames]) {
      const index = store.index(indexName);
      indexes[indexName] = { keyPath: index.keyPath, unique: index.unique, multiEntry: index.multiEntry };
    }
    layout[name] = { keyPath: store.keyPath, autoIncrement: store.autoIncrement, indexes };
  }
  return layout;
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe('TC-001 collection store layout', () => {
  it('a new collection database has exactly the stores and indexes of §8.4.1', async () => {
    const db = await prepareCollection('recall-tc001');
    expect(db.version).toBe(SCHEMA_VERSION);
    expect(describeLayout(db)).toEqual(EXPECTED);
    db.close();
  });

  it('opening an existing collection again leaves the layout unchanged', async () => {
    (await prepareCollection('recall-tc001b')).close();
    const db = await prepareCollection('recall-tc001b');
    expect(describeLayout(db)).toEqual(EXPECTED);
    db.close();
  });
});
