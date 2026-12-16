// TC-115 built manifest (§9.4), TC-116 built index.html (§12.3 CSP, Apple tags) and 404.html,
// plus the service worker's precache list. Builds into a temp folder, so it runs before `npm run build`.
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postbuild } from '../../../scripts/postbuild.mjs';

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; " +
  "media-src 'self' blob:; font-src 'self' blob: data:; connect-src 'self'; frame-src 'none'; " +
  "worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; manifest-src 'self'";

let out = '';
const read = (file: string): string => readFileSync(join(out, file), 'utf8');

beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), 'recall-build-'));
  await build({ configFile: 'vite.config.ts', logLevel: 'silent', build: { outDir: out, emptyOutDir: true } });
  postbuild(out);
}, 120_000);

afterAll(() => {
  if (out) rmSync(out, { recursive: true, force: true });
});

interface Icon {
  src: string;
  sizes: string;
  type?: string;
  purpose?: string;
}

describe('TC-115 built manifest (§9.4)', () => {
  it('has the members of §9.4 with relative start_url and scope', () => {
    const manifest = JSON.parse(read('manifest.webmanifest')) as Record<string, unknown>;
    expect(manifest).toMatchObject({
      name: expect.any(String) as unknown,
      short_name: expect.any(String) as unknown,
      start_url: './',
      scope: './',
      display: 'standalone',
    });
    expect(manifest.file_handlers).toEqual([
      {
        action: './import',
        accept: {
          'application/zip': ['.recall'],
          'text/csv': ['.csv'],
          'text/tab-separated-values': ['.tsv'],
          'text/plain': ['.txt'],
        },
      },
    ]);
  });

  it('lists 192 and 512 icons and a maskable icon, all present in the build as PNG', () => {
    const icons = (JSON.parse(read('manifest.webmanifest')) as { icons: Icon[] }).icons;
    const sizes = icons.filter((i) => (i.purpose ?? 'any').includes('any')).map((i) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(icons.some((i) => i.purpose?.includes('maskable'))).toBe(true);
    for (const icon of icons) {
      const bytes = readFileSync(join(out, icon.src));
      expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
      const [w, h] = icon.sizes.split('x').map(Number);
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([w, h]);
    }
  });
});

describe('TC-116 built index.html and 404.html', () => {
  it('carries the CSP of §12.3 as a meta tag', () => {
    const html = read('index.html');
    const match = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html);
    expect(match?.[1]).toBe(CSP);
  });

  it('has viewport-fit=cover, Apple tags, the manifest link and real icons', () => {
    const html = read('index.html');
    expect(html).toMatch(/<meta name="viewport" content="[^"]*viewport-fit=cover[^"]*"/);
    expect(html).toMatch(/<link rel="apple-touch-icon"[^>]*href="\/learning\/icons\/[^"]+\.png"/);
    expect(html).toMatch(/<meta name="apple-mobile-web-app-capable" content="yes"/);
    expect(html).toMatch(/<meta name="apple-mobile-web-app-status-bar-style" content="[^"]+"/);
    expect(html).toMatch(/<link rel="manifest" href="\/learning\/manifest\.webmanifest"/);
    expect(html).not.toContain('href="data:,"');
  });

  it('has no inline script', () => {
    const html = read('index.html');
    for (const tag of html.match(/<script\b[^>]*>[\s\S]*?<\/script>/g) ?? []) {
      expect(tag).toMatch(/\ssrc="/);
      expect(
        tag
          .replace(/<script\b[^>]*>/, '')
          .replace('</script>', '')
          .trim(),
      ).toBe('');
    }
  });

  it('writes 404.html byte-identical to index.html', () => {
    expect(readFileSync(join(out, '404.html')).equals(readFileSync(join(out, 'index.html')))).toBe(true);
  });
});

describe('service worker precache', () => {
  it('emits sw.js at the base with every hashed asset, index.html, the manifest and icons precached', () => {
    expect(existsSync(join(out, 'sw.js'))).toBe(true);
    const sw = read('sw.js');
    const entries = JSON.parse(/__RECALL_PRECACHE__=(\[[^\]]*\])/.exec(sw)?.[1] ?? '[]') as Array<{
      url: string;
      revision: string;
    }>;
    const urls = entries.map((e) => e.url);
    const assets = readdirSync(join(out, 'assets')).filter((f) => !f.endsWith('.map'));
    expect(urls).toEqual(
      expect.arrayContaining([...assets.map((f) => `assets/${f}`), 'index.html', 'manifest.webmanifest']),
    );
    expect(urls.some((u) => u.startsWith('icons/'))).toBe(true);
    expect(urls.some((u) => u.endsWith('.map') || u === '404.html' || u === 'sw.js')).toBe(false);
    const index = entries.find((e) => e.url === 'index.html');
    expect(index?.revision).toBe(
      createHash('sha256')
        .update(readFileSync(join(out, 'index.html')))
        .digest('hex')
        .slice(0, 16),
    );
  });
});
