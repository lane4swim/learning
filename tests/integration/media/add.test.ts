// TC-147 (TC-096, media.add path): an SVG with scripts added via media.add is stored cleaned and the
// cleaning is reported (FR-136). Also AC-IU-037-1 through the service: stored names follow the
// FR-053 table and identical content is stored once. Plan IU-037.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MediaFile } from '../../../src/domain/model/types';
import { RecallError } from '../../../src/shared/errors';
import { methods } from '../../../src/worker/rpc/methods/media';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { prepareCollection } from '../../../src/worker/store/migrations';

const NAME = 'recall-media-add';

const services = {
  lock: { state: 'writer', assertWriter: () => undefined },
  activeDatabase: NAME,
} as unknown as WorkerServices;

const ctx: MethodContext = {
  services,
  signal: new AbortController().signal,
  progress: () => undefined,
  throwIfCancelled: () => undefined,
};

function call(method: string, params: unknown): Promise<unknown> {
  const fn = methods[method];
  if (!fn) throw new Error(`${method} is not registered`);
  return Promise.resolve().then(() => fn(params, ctx));
}

interface AddResult {
  storedName: string;
  removed: string[];
}
const add = (name: string, bytes: unknown): Promise<AddResult> =>
  call('media.add', { name, bytes }) as Promise<AddResult>;
const text = (s: string): Uint8Array => new TextEncoder().encode(s);

async function stored(): Promise<MediaFile[]> {
  const db = await prepareCollection(NAME);
  const all = (await db.getAll('media')) as MediaFile[];
  db.close();
  return all;
}

async function hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  (await prepareCollection(NAME)).close();
});
afterEach(() => {
  closeCollectionDb();
});

const HOSTILE = `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">
<style>@keyframes s{to{stroke-dashoffset:0}} .s{animation:s 2s}</style>
<script>alert(2)</script><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>
<path class="s" d="M0 0L5 5" stroke-dasharray="9" stroke-dashoffset="9"><animate attributeName="d"/></path></svg>`;

describe('TC-147 media.add cleans SVG files (FR-136, TC-096)', () => {
  it('stores the cleaned SVG and reports what was removed', async () => {
    const result = await add('stroke.svg', text(HOSTILE));
    expect(result).toEqual({
      storedName: 'stroke.svg',
      removed: ['event-handler', 'foreignObject', 'script', 'smil'],
    });

    const [file] = await stored();
    if (!file) throw new Error('nothing stored');
    const svg = await file.blob.text();
    expect(svg).not.toMatch(/script|onload|foreignObject|<animate/);
    expect(svg).toContain('@keyframes s');
    expect(svg).toContain('stroke-dashoffset="9"');
    expect(file.blob.type).toBe('image/svg+xml');
    expect(file.size).toBe(file.blob.size);
    expect(file.sha1).toBe(await hex(await file.blob.arrayBuffer()));
  });

  it('a clean SVG is stored byte-equivalent in content and reports nothing', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1"/></svg>';
    expect(await add('ok.svg', text(svg))).toEqual({ storedName: 'ok.svg', removed: [] });
    const [file] = await stored();
    expect(await file?.blob.text()).toBe(svg);
  });

  it('an SVG that does not parse is refused with VALIDATION and nothing is stored', async () => {
    await expect(add('bad.svg', text('<svg><g></svg>'))).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(add('bad2.svg', new Uint8Array([0xff, 0xfe, 0x00]))).rejects.toMatchObject({ code: 'VALIDATION' });
    expect(await stored()).toEqual([]);
  });

  it('only .svg names are cleaned; other files are stored as given', async () => {
    const html = '<script>alert(1)</script>';
    expect(await add('page.html', text(html))).toEqual({ storedName: 'page.html', removed: [] });
    const [file] = await stored();
    expect(await file?.blob.text()).toBe(html);
    expect(file?.blob.type).toBe('application/octet-stream');
  });
});

describe('TC-143 media.add names and de-duplication (FR-053, AC-IU-037-1)', () => {
  it('stores each file under its normalised name', async () => {
    const rows: Array<[string, string]> = [
      ['cafe\u0301.jpg', 'caf\u00e9.jpg'],
      ['a:b?c*.png', 'abc.png'],
      ['../../x.mp3', '....x.mp3'],
      [`${'a'.repeat(200)}.jpg`, `${'a'.repeat(116)}.jpg`],
    ];
    for (const [i, [input, expected]] of rows.entries()) {
      const result = await add(input, new Uint8Array([i, 1, 2, 3]));
      expect(result.storedName).toBe(expected);
    }
    expect((await stored()).map((f) => f.name).sort()).toEqual(rows.map(([, e]) => e).sort());
  });

  it('identical content is stored once and returns the existing name', async () => {
    const bytes = new Uint8Array([9, 9, 9]);
    expect((await add('one.png', bytes)).storedName).toBe('one.png');
    expect((await add('two.png', bytes)).storedName).toBe('one.png');
    expect((await add('one.png', bytes.buffer)).storedName).toBe('one.png');
    expect(await stored()).toHaveLength(1);
  });

  it('the same name with different content gets a unique name', async () => {
    await add('pic.png', new Uint8Array([1]));
    const second = await add('pic.png', new Uint8Array([2]));
    const sha = await hex(new Uint8Array([2]).buffer);
    expect(second.storedName).toBe(`pic-${sha}.png`);
    expect((await stored()).map((f) => f.name).sort()).toEqual(['pic.png', `pic-${sha}.png`].sort());
  });

  it('accepts ArrayBuffer, typed arrays and Blobs; records size, sha1 and mtime in seconds', async () => {
    const before = Math.floor(Date.now() / 1000);
    await add('b.bin', new Blob([new Uint8Array([7, 8])]));
    await add('c.bin', new Uint16Array([1]));
    const files = await stored();
    expect(files.map((f) => f.size)).toEqual([2, 2]);
    for (const f of files) {
      expect(f.sha1).toMatch(/^[0-9a-f]{40}$/);
      expect(f.mtime).toBeGreaterThanOrEqual(before);
      expect(f.mtime).toBeLessThan(before + 100);
    }
  });

  it.each<[unknown, string]>([
    [undefined, 'no params'],
    [{ name: 'x.png' }, 'no bytes'],
    [{ name: 3, bytes: new Uint8Array() }, 'name not a string'],
    [{ name: '??', bytes: new Uint8Array([1]) }, 'name empty after normalising'],
    [{ name: 'x.png', bytes: 'abc' }, 'bytes not binary'],
  ])('rejects %o (%s) with VALIDATION', async (params) => {
    const error: unknown = await call('media.add', params).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RecallError);
    expect(error).toMatchObject({ code: 'VALIDATION' });
  });
});

describe('media.get (blob fallback, FR-061)', () => {
  it('returns the stored blob and its type, NOT_FOUND for a missing name', async () => {
    await add('a.mp3', new Uint8Array([1, 2, 3]));
    const got = (await call('media.get', { name: 'a.mp3' })) as { name: string; blob: Blob; type: string };
    expect(got.name).toBe('a.mp3');
    expect(got.type).toBe('audio/mpeg');
    expect([...new Uint8Array(await got.blob.arrayBuffer())]).toEqual([1, 2, 3]);
    await expect(call('media.get', { name: 'missing.mp3' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call('media.get', {})).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});
