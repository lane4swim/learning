// TC-112 writer lock, steal and BroadcastChannel notification (plan IU-002, spec §11.4).
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { RecallError } from '../../../src/shared/errors';
import { openDatabase } from '../../../src/worker/store/db';
import { createWriterLock, LOCK_NAME, type WriterLock } from '../../../src/worker/store/lock';
import { runCommand } from '../../../src/worker/store/tx';
import { freshIndexedDb } from './helpers';

const opened: WriterLock[] = [];
function instance(name: string): WriterLock {
  const lock = createWriterLock({ name, instanceId: name });
  opened.push(lock);
  return lock;
}

afterEach(() => {
  for (const lock of opened.splice(0)) lock.dispose();
});

function nextState(lock: WriterLock): Promise<string> {
  return new Promise((resolve) => {
    const off = lock.onChange((state) => {
      off();
      resolve(state);
    });
  });
}

describe('TC-112 writer lock', () => {
  it('uses the lock name of §11.4', () => {
    expect(LOCK_NAME).toBe('recall-db-writer');
  });

  it('gives the lock to the first instance and makes the second read-only', async () => {
    const first = instance('tc112-a');
    const second = instance('tc112-a');
    expect(await first.acquire()).toBe('writer');
    expect(await second.acquire()).toBe('read-only');
    expect(() => {
      second.assertWriter();
    }).toThrow(RecallError);
    expect(() => {
      first.assertWriter();
    }).not.toThrow();
  });

  it('rejects writes from a read-only instance with DB_LOCKED_ELSEWHERE', async () => {
    freshIndexedDb();
    const db = await openDatabase('recall-lock', {
      version: 1,
      upgrade: (d) => d.createObjectStore('a', { keyPath: 'id' }),
    });
    const first = instance('tc112-b');
    const second = instance('tc112-b');
    await first.acquire();
    await second.acquire();
    await expect(runCommand(db, ['a'], second, (tx) => tx.objectStore('a').put({ id: 1 }))).rejects.toMatchObject({
      code: 'DB_LOCKED_ELSEWHERE',
    });
    db.close();
  });

  it('after steal notifies the old holder, which goes read-only, and the new holder can write', async () => {
    freshIndexedDb();
    const db = await openDatabase('recall-steal', {
      version: 1,
      upgrade: (d) => d.createObjectStore('a', { keyPath: 'id' }),
    });
    const first = instance('tc112-c');
    const second = instance('tc112-c');
    await first.acquire();
    await second.acquire();
    const notified = nextState(first);

    expect(await second.acquire({ steal: true })).toBe('writer');
    expect(await notified).toBe('read-only');
    expect(first.state).toBe('read-only');
    await expect(runCommand(db, ['a'], first, (tx) => tx.objectStore('a').put({ id: 1 }))).rejects.toMatchObject({
      code: 'DB_LOCKED_ELSEWHERE',
    });
    await runCommand(db, ['a'], second, (tx) => tx.objectStore('a').put({ id: 2 }));
    expect(await db.get('a', 2)).toEqual({ id: 2 });
    db.close();
  });

  it('announces a takeover on the BroadcastChannel', async () => {
    const first = instance('tc112-d');
    const second = instance('tc112-d');
    await first.acquire();
    const channel = new BroadcastChannel('tc112-d');
    const message = new Promise<unknown>((resolve) => {
      channel.onmessage = (event: MessageEvent) => {
        resolve(event.data);
      };
    });
    await second.acquire({ steal: true });
    expect(await message).toEqual({ type: 'taken-over', by: 'tc112-d' });
    channel.close();
  });
});
