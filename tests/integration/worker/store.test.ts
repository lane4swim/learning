// TC-109 command atomicity, TC-110 pointer and leftover cleanup, TC-111 version guard (plan IU-002).
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import { RecallError } from '../../../src/shared/errors';
import { openDatabase, type DatabaseSchema } from '../../../src/worker/store/db';
import { BACKUPS_DB, META_DB, readPointer, resolveActiveDatabase } from '../../../src/worker/store/pointer';
import { runCommand } from '../../../src/worker/store/tx';
import { databaseNames, freshIndexedDb } from './helpers';

const testSchema: DatabaseSchema = {
  version: 1,
  upgrade(db) {
    db.createObjectStore('a', { keyPath: 'id' });
    db.createObjectStore('b', { keyPath: 'id' });
  },
};
const writer = { assertWriter: () => undefined };

beforeEach(() => {
  freshIndexedDb();
});

async function createDb(name: string, version = 1, record?: { id: number }): Promise<void> {
  const db = await openDB(name, version, {
    upgrade(d) {
      d.createObjectStore('a', { keyPath: 'id' });
    },
  });
  if (record) await db.put('a', record);
  db.close();
}

describe('TC-109 repository command helper', () => {
  it('commits all stores of a successful command and returns after complete', async () => {
    const db = await openDatabase('recall-t1', testSchema);
    const result = await runCommand(db, ['a', 'b'], writer, async (tx) => {
      await tx.objectStore('a').put({ id: 1 });
      await tx.objectStore('b').put({ id: 2 });
      return 'done';
    });
    expect(result).toBe('done');
    expect(await db.get('a', 1)).toEqual({ id: 1 });
    expect(await db.get('b', 2)).toEqual({ id: 2 });
    db.close();
  });

  it('changes no store when one request of a multi-store command fails', async () => {
    const db = await openDatabase('recall-t2', testSchema);
    await db.put('b', { id: 7, v: 'before' });
    await expect(
      runCommand(db, ['a', 'b'], writer, async (tx) => {
        await tx.objectStore('a').put({ id: 1 });
        await tx.objectStore('b').put({ id: 7, v: 'after' });
        await tx.objectStore('b').add({ id: 7, v: 'duplicate key' }); // ConstraintError
      }),
    ).rejects.toBeInstanceOf(RecallError);
    expect(await db.get('a', 1)).toBeUndefined();
    expect(await db.get('b', 7)).toEqual({ id: 7, v: 'before' });
    db.close();
  });

  it('changes no store when the command callback throws after writing', async () => {
    const db = await openDatabase('recall-t3', testSchema);
    await expect(
      runCommand(db, ['a', 'b'], writer, async (tx) => {
        await tx.objectStore('a').put({ id: 1 });
        throw new RecallError('VALIDATION', 'rejected');
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    expect(await db.count('a')).toBe(0);
    db.close();
  });

  it('refuses to write without the writer lock', async () => {
    const db = await openDatabase('recall-t4', testSchema);
    const readOnly = {
      assertWriter: () => {
        throw new RecallError('DB_LOCKED_ELSEWHERE', 'read-only');
      },
    };
    await expect(runCommand(db, ['a'], readOnly, (tx) => tx.objectStore('a').put({ id: 1 }))).rejects.toMatchObject({
      code: 'DB_LOCKED_ELSEWHERE',
    });
    expect(await db.count('a')).toBe(0);
    db.close();
  });
});

describe('TC-110 pointer and startup cleanup (BR-066)', () => {
  it('creates a new recall-<id> database and the pointer on a fresh profile', async () => {
    const active = await resolveActiveDatabase({ now: 1734264000000, schema: testSchema });
    expect(active.name).toMatch(/^recall-.+/);
    expect(active.created).toBe(true);
    expect(await readPointer()).toEqual({ key: 'active', db: active.name, switchedAt: 1734264000000 });
    expect(await databaseNames()).toEqual([META_DB, active.name].sort());
  });

  it('keeps the pointer on the next start', async () => {
    const first = await resolveActiveDatabase({ now: 1, schema: testSchema });
    const second = await resolveActiveDatabase({ now: 2, schema: testSchema });
    expect(second).toEqual({ name: first.name, created: false, deleted: [] });
  });

  it('deletes leftover recall-* databases and never touches recall-backups, recall-meta or others', async () => {
    const first = await resolveActiveDatabase({ now: 1, schema: testSchema });
    if (first.name === null) throw new Error('no active database');
    await createDb(first.name, 1, { id: 1 });
    await createDb(BACKUPS_DB, 1, { id: 2 });
    await createDb('recall-1734000000000', 1, { id: 3 }); // unfinished restore
    await createDb('other-app', 1, { id: 4 });

    const active = await resolveActiveDatabase({ now: 2, schema: testSchema });

    expect(active.deleted).toEqual(['recall-1734000000000']);
    expect(await databaseNames()).toEqual([BACKUPS_DB, META_DB, first.name, 'other-app'].sort());
    const backups = await openDB(BACKUPS_DB);
    expect(await backups.get('a', 2)).toEqual({ id: 2 });
    backups.close();
  });
  it('adopts an existing collection when the pointer is missing and deletes nothing (NFR-AVAIL-003)', async () => {
    await createDb('recall-1700000000000', 1, { id: 1 });
    await createDb('recall-1710000000000', 1, { id: 2 });
    const active = await resolveActiveDatabase({ now: 3, schema: testSchema });
    expect(active).toEqual({ name: 'recall-1710000000000', created: false, deleted: [] });
    expect(await readPointer()).toMatchObject({ db: 'recall-1710000000000' });
    expect(await databaseNames()).toEqual([META_DB, 'recall-1700000000000', 'recall-1710000000000'].sort());
  });

  it('a read-only instance neither creates nor deletes databases', async () => {
    await createDb('recall-1700000000000', 1, { id: 1 });
    const active = await resolveActiveDatabase({ now: 3, schema: testSchema, writer: false });
    expect(active).toEqual({ name: null, created: false, deleted: [] });
    expect(await databaseNames()).toEqual(['recall-1700000000000']);
  });
});

describe('TC-111 version guard', () => {
  it('fails with DB_VERSION_NEWER and leaves a newer database unchanged', async () => {
    await createDb('recall-newer', 5, { id: 9 });
    const error: unknown = await openDatabase('recall-newer', testSchema).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RecallError);
    expect(error).toMatchObject({ code: 'DB_VERSION_NEWER' });
    const db = await openDB('recall-newer');
    expect(db.version).toBe(5);
    expect(await db.get('a', 9)).toEqual({ id: 9 });
    db.close();
  });
});
