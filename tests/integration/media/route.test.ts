// The service-worker media route against a fake-indexeddb profile: media-read.ts resolves the
// pointer, opens the active database read-only and never creates a database; the route answers
// with the FR-135 headers, 206 for Range (IOS-07) and 404 for missing files. The browser half of
// TC-094/TC-145 runs in tests/e2e/media/. Plan IU-037.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MEDIA_CSP } from '../../../src/domain/media/http';
import { methods } from '../../../src/worker/rpc/methods/media';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { readMedia } from '../../../src/worker/store/media-read';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { META_DB, writePointer } from '../../../src/worker/store/pointer';
import { mediaNameFromUrl, respondMedia } from '../../../src/sw/routes/media';

const NAME = 'recall-media-route';
const SCOPE = 'https://app.example/learning/';

const ctx: MethodContext = {
  services: {
    lock: { state: 'writer', assertWriter: () => undefined },
    activeDatabase: NAME,
  } as unknown as WorkerServices,
  signal: new AbortController().signal,
  progress: () => undefined,
  throwIfCancelled: () => undefined,
};

async function add(name: string, bytes: Uint8Array): Promise<string> {
  const fn = methods['media.add'];
  if (!fn) throw new Error('media.add missing');
  const result = (await fn({ name, bytes }, ctx)) as { storedName: string };
  return result.storedName;
}

async function databases(): Promise<string[]> {
  return (await indexedDB.databases()).map((d) => d.name ?? '');
}

const AUDIO = Uint8Array.from({ length: 256 }, (_, i) => i);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => {
  closeCollectionDb();
});

describe('media-read.ts', () => {
  it('reads a file of the active database named by the pointer', async () => {
    (await prepareCollection(NAME)).close();
    await writePointer(NAME, 1);
    await add('a.mp3', AUDIO);
    closeCollectionDb();
    const file = await readMedia('a.mp3');
    expect(file?.name).toBe('a.mp3');
    expect(file?.blob.size).toBe(256);
    expect(await readMedia('missing.mp3')).toBeNull();
  });

  it('creates no database when there is no profile', async () => {
    expect(await readMedia('a.mp3')).toBeNull();
    expect(await databases()).toEqual([]);
  });

  it('creates no collection database when the pointer names a missing one', async () => {
    await writePointer('recall-gone', 1);
    expect(await readMedia('a.mp3')).toBeNull();
    expect(await databases()).toEqual([META_DB]);
  });

  it('closes its connections, so a later upgrade or delete is not blocked', async () => {
    (await prepareCollection(NAME)).close();
    await writePointer(NAME, 1);
    await readMedia('x.png');
    const deleted = await new Promise<string>((resolve) => {
      const request = indexedDB.deleteDatabase(NAME);
      request.onsuccess = () => {
        resolve('deleted');
      };
      request.onblocked = () => {
        resolve('blocked');
      };
    });
    expect(deleted).toBe('deleted');
  });
});

describe('media route', () => {
  beforeEach(async () => {
    (await prepareCollection(NAME)).close();
    await writePointer(NAME, 1);
    await add('a.mp3', AUDIO);
    await add('caf\u00e9 #1.svg', new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'));
    closeCollectionDb();
  });

  const get = (path: string, headers: Record<string, string> = {}): Promise<Response> =>
    respondMedia(new Request(new URL(path, SCOPE), { headers }), SCOPE, readMedia);

  it('matches media/<one encoded segment> under the scope only', () => {
    expect(mediaNameFromUrl(new URL('media/a.mp3', SCOPE), SCOPE)).toBe('a.mp3');
    expect(mediaNameFromUrl(new URL('media/caf%C3%A9%20%231.svg', SCOPE), SCOPE)).toBe('caf\u00e9 #1.svg');
    expect(mediaNameFromUrl(new URL('media/', SCOPE), SCOPE)).toBeNull();
    expect(mediaNameFromUrl(new URL('media/a/b.png', SCOPE), SCOPE)).toBeNull();
    expect(mediaNameFromUrl(new URL('media/%E0%A4%A', SCOPE), SCOPE)).toBeNull();
    expect(mediaNameFromUrl(new URL('other/a.mp3', SCOPE), SCOPE)).toBeNull();
    expect(mediaNameFromUrl(new URL('https://app.example/media/a.mp3'), SCOPE)).toBeNull();
  });

  it('serves the whole file with the FR-135 headers', async () => {
    const response = await get('media/a.mp3');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('audio/mpeg');
    expect(response.headers.get('Content-Security-Policy')).toBe(MEDIA_CSP);
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    expect(response.headers.get('Content-Length')).toBe('256');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(AUDIO);
  });

  it('serves an encoded name', async () => {
    const response = await get(`media/${encodeURIComponent('caf\u00e9 #1.svg')}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml');
  });

  it('answers a Range request with 206 and the requested bytes (IOS-07)', async () => {
    const response = await get('media/a.mp3', { Range: 'bytes=10-19' });
    expect(response.status).toBe(206);
    expect(response.headers.get('Content-Range')).toBe('bytes 10-19/256');
    expect(response.headers.get('Content-Length')).toBe('10');
    expect(response.headers.get('Content-Security-Policy')).toBe(MEDIA_CSP);
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);

    const open = await get('media/a.mp3', { Range: 'bytes=250-' });
    expect(open.headers.get('Content-Range')).toBe('bytes 250-255/256');
  });

  it('answers an unsatisfiable range with 416 and an invalid one with the whole file', async () => {
    const bad = await get('media/a.mp3', { Range: 'bytes=300-' });
    expect(bad.status).toBe(416);
    expect(bad.headers.get('Content-Range')).toBe('bytes */256');
    expect(bad.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const ignored = await get('media/a.mp3', { Range: 'bytes=5-1' });
    expect(ignored.status).toBe(200);
  });

  it('answers a missing file with 404 and the same security headers', async () => {
    const response = await get('media/missing.mp3');
    expect(response.status).toBe(404);
    expect(response.headers.get('Content-Security-Policy')).toBe(MEDIA_CSP);
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
  });

  it('answers 503 with the security headers when the store cannot be read', async () => {
    const response = await respondMedia(new Request(new URL('media/a.mp3', SCOPE)), SCOPE, () =>
      Promise.reject(new Error('boom')),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get('Content-Security-Policy')).toBe(MEDIA_CSP);
  });
});
