// TC-146: without a controlling service worker, media URLs resolve to blob URLs that are revoked
// when the card view releases them (FR-061, AC-IU-037-5); with one, they are /learning/media/ URLs.
// Plan IU-037.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMediaResolver, type ObjectUrls } from '../../../src/ui/media/resolve';
import { methods } from '../../../src/worker/rpc/methods/media';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { prepareCollection } from '../../../src/worker/store/migrations';

const NAME = 'recall-media-resolve';

const ctx: MethodContext = {
  services: {
    lock: { state: 'writer', assertWriter: () => undefined },
    activeDatabase: NAME,
  } as unknown as WorkerServices,
  signal: new AbortController().signal,
  progress: () => undefined,
  throwIfCancelled: () => undefined,
};

/** The RPC client as the UI sees it, calling the worker methods directly. */
const calls: string[] = [];
const rpc = {
  call: async <T>(method: string, params?: unknown): Promise<T> => {
    calls.push(method);
    const fn = methods[method];
    if (!fn) throw new Error(`${method} missing`);
    return (await fn(params, ctx)) as T;
  },
};

/** Records object URLs like the browser would, so the test can see what is live. */
function fakeObjectUrls(): ObjectUrls & { live: Map<string, Blob> } {
  const live = new Map<string, Blob>();
  let n = 0;
  return {
    live,
    create(blob) {
      n += 1;
      const url = `blob:test/${String(n)}`;
      live.set(url, blob);
      return url;
    },
    revoke(url) {
      live.delete(url);
    },
  };
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  (await prepareCollection(NAME)).close();
  calls.length = 0;
  await rpc.call('media.add', { name: 'a.png', bytes: new Uint8Array([1, 2]) });
  await rpc.call('media.add', { name: 'b c.mp3', bytes: new Uint8Array([3]) });
  calls.length = 0;
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-146 media URL resolution', () => {
  it('without a controlling service worker: blob URLs, revoked on release', async () => {
    const urls = fakeObjectUrls();
    const resolver = createMediaResolver({ base: '/learning/', controlled: () => false, rpc, objectUrls: urls });

    const lease = await resolver.resolve(['a.png', 'b c.mp3', 'a.png', 'missing.png']);
    expect([...lease.urls.keys()].sort()).toEqual(['a.png', 'b c.mp3']);
    for (const url of lease.urls.values()) expect(url).toMatch(/^blob:/);
    expect(urls.live.size).toBe(2);
    const png = urls.live.get(lease.urls.get('a.png') ?? '');
    expect([...new Uint8Array((await png?.arrayBuffer()) ?? new ArrayBuffer(0))]).toEqual([1, 2]);
    expect(calls.filter((m) => m === 'media.get')).toHaveLength(3); // duplicates fetched once

    lease.release();
    expect(urls.live.size).toBe(0);
    lease.release(); // idempotent
    expect(urls.live.size).toBe(0);
  });

  it('two leases are independent: releasing one keeps the other', async () => {
    const urls = fakeObjectUrls();
    const resolver = createMediaResolver({ base: '/learning/', controlled: () => false, rpc, objectUrls: urls });
    const first = await resolver.resolve(['a.png']);
    const second = await resolver.resolve(['a.png']);
    first.release();
    expect(urls.live.has(second.urls.get('a.png') ?? '')).toBe(true);
    second.release();
    expect(urls.live.size).toBe(0);
  });

  it('with a controlling service worker: media route URLs, no RPC, nothing to revoke', async () => {
    const urls = fakeObjectUrls();
    const resolver = createMediaResolver({ base: '/learning/', controlled: () => true, rpc, objectUrls: urls });
    const lease = await resolver.resolve(['a.png', 'b c.mp3', 'x#1?.png']);
    expect(Object.fromEntries(lease.urls)).toEqual({
      'a.png': '/learning/media/a.png',
      'b c.mp3': '/learning/media/b%20c.mp3',
      'x#1?.png': '/learning/media/x%231%3F.png',
    });
    expect(calls).toEqual([]);
    lease.release();
    expect(urls.live.size).toBe(0);
  });

  it('mediaUrl builds the route URL for a name', () => {
    const resolver = createMediaResolver({ base: '/learning/', controlled: () => true, rpc });
    expect(resolver.mediaUrl('caf\u00e9.png')).toBe('/learning/media/caf%C3%A9.png');
  });
});
