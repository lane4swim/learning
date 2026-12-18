// Blob storage probe (FR-052, IOS-01): WebKit refuses Blobs in IndexedDB in Private Browsing
// ("Error preparing Blob/File data to be stored in object store"); the app then warns with a
// banner. The probe writes nothing: its transaction is always aborted.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { IDBPDatabase } from 'idb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { methods } from '../../../src/worker/rpc/methods/media';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { probeBlobStorage } from '../../../src/worker/store/blobProbe';
import { prepareCollection } from '../../../src/worker/store/migrations';

const NAME = 'recall-media-probe';

const ctx: MethodContext = {
  services: {
    lock: { state: 'reader', assertWriter: () => undefined },
    activeDatabase: NAME,
  } as unknown as WorkerServices,
  signal: new AbortController().signal,
  progress: () => undefined,
  throwIfCancelled: () => undefined,
};

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

afterEach(() => {
  closeCollectionDb();
});

describe('Blob storage probe', () => {
  it('reports support and leaves the media store empty', async () => {
    const db = await prepareCollection(NAME);
    await expect(probeBlobStorage(db)).resolves.toBe(true);
    expect(await db.count('media')).toBe(0);
    db.close();
  });

  it('reports no support when storing a Blob fails', async () => {
    let aborted = false;
    const failing = {
      transaction: () => ({
        store: { put: () => Promise.reject(new DOMException('Error preparing Blob/File data', 'UnknownError')) },
        done: Promise.reject(new DOMException('aborted', 'AbortError')),
        abort: () => {
          aborted = true;
        },
      }),
    } as unknown as IDBPDatabase;
    await expect(probeBlobStorage(failing)).resolves.toBe(false);
    expect(aborted).toBe(true);
  });

  it('media.storageCheck answers {blobs} without the writer lock', async () => {
    const fn = methods['media.storageCheck'];
    expect(fn).toBeDefined();
    await expect(Promise.resolve(fn?.(undefined, ctx))).resolves.toEqual({ blobs: true });
  });
});
