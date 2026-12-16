// TC-129: migration runner (§8.9, FR-114).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Progress } from '../../../src/shared/rpc';
import { prepareDatabase, type Migration, type PreUpgradeHook } from '../../../src/worker/store/migrations/runner';
import { v1 } from '../../../src/worker/store/migrations/v1';

const NAME = 'recall-tc129';

async function versionOnDisk(): Promise<number | undefined> {
  return (await indexedDB.databases()).find((d) => d.name === NAME)?.version;
}

async function seedV1(count: number): Promise<void> {
  const db = await prepareDatabase(NAME, { migrations: [v1] });
  const tx = db.transaction('notes', 'readwrite');
  for (let id = 1; id <= count; id++) void tx.store.put({ id, guid: `g${String(id)}`, mid: 1, tags: [], csum: 0 });
  await tx.done;
  db.close();
}

/** Test v2: a new index (onupgradeneeded) and a data rewrite that counts how often it ran per record. */
function testV2(failOnId?: { id: number; times: number }): Migration {
  let failures = 0;
  return {
    version: 2,
    upgrade(_db, tx) {
      tx.objectStore('notes').createIndex('visits', 'visits');
    },
    rewrites: [
      {
        store: 'notes',
        map(record) {
          const r = record as { id: number; visits?: number };
          if (failOnId && r.id === failOnId.id && failures < failOnId.times) {
            failures += 1;
            throw new Error('interrupted');
          }
          return { ...r, visits: (r.visits ?? 0) + 1 };
        },
      },
    ],
  };
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe('TC-129 migration runner', () => {
  it('upgrades a v1 database with records to v2: hook first, then index change, then chunked rewrite with progress', async () => {
    await seedV1(5);
    const calls: Array<{ fromVersion: number; toVersion: number; onDisk: number | undefined }> = [];
    const hook: PreUpgradeHook = async ({ fromVersion, toVersion }) => {
      calls.push({ fromVersion, toVersion, onDisk: await versionOnDisk() });
    };
    const progress: Progress[] = [];

    const db = await prepareDatabase(NAME, {
      migrations: [v1, testV2()],
      hooks: [hook],
      chunkSize: 2,
      onProgress: (p) => progress.push(p),
    });

    expect(calls).toEqual([{ fromVersion: 1, toVersion: 2, onDisk: 1 }]);
    expect(db.version).toBe(2);
    expect([...db.transaction('notes').store.indexNames]).toContain('visits');
    const notes = (await db.getAll('notes')) as Array<{ visits: number }>;
    expect(notes.map((n) => n.visits)).toEqual([1, 1, 1, 1, 1]);
    expect(progress.map((p) => [p.done, p.total])).toEqual([
      [2, 5],
      [4, 5],
      [5, 5],
    ]);
    expect(progress.every((p) => p.phase === 'migrate')).toBe(true);
    expect(await db.get('meta', 'migration')).toBeUndefined();
    db.close();
  });

  it('resumes an interrupted data migration where it stopped, so no record is rewritten twice', async () => {
    await seedV1(5);
    const v2 = testV2({ id: 4, times: 1 });
    await expect(prepareDatabase(NAME, { migrations: [v1, v2], chunkSize: 2 })).rejects.toThrow('interrupted');
    expect(await versionOnDisk()).toBe(2);

    const db = await prepareDatabase(NAME, { migrations: [v1, v2], chunkSize: 2 });
    const notes = (await db.getAll('notes')) as Array<{ visits: number }>;
    expect(notes.map((n) => n.visits)).toEqual([1, 1, 1, 1, 1]);
    db.close();
  });

  it('a failing pre-upgrade hook leaves the database at its old version', async () => {
    await seedV1(1);
    const failing: PreUpgradeHook = () => Promise.reject(new Error('backup failed'));
    await expect(prepareDatabase(NAME, { migrations: [v1, testV2()], hooks: [failing] })).rejects.toThrow(
      'backup failed',
    );
    expect(await versionOnDisk()).toBe(1);
  });

  it('a fresh database runs no hooks and no rewrites', async () => {
    let hooks = 0;
    const db = await prepareDatabase(NAME, {
      migrations: [v1, testV2()],
      hooks: [
        () => {
          hooks += 1;
          return Promise.resolve();
        },
      ],
    });
    expect(hooks).toBe(0);
    expect(db.version).toBe(2);
    db.close();
  });

  it('refuses a database newer than the newest migration (DB_VERSION_NEWER)', async () => {
    (await openDB(NAME, 7)).close();
    await expect(prepareDatabase(NAME, { migrations: [v1] })).rejects.toMatchObject({ code: 'DB_VERSION_NEWER' });
  });
});
