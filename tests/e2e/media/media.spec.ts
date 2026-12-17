// TC-094 (FR-135, SEC-008) and TC-145 (IOS-07): the service-worker media route. Runs against the
// GitHub-Pages-like server of tests/e2e/pwa/ so the service worker is active, and seeds media
// through window.__recall (only in `--mode e2e` builds). Plan IU-037.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { DIST, waitForOfflineReady } from '../pwa/helpers';
import { startPagesServer, type PagesServer } from '../pwa/pages-server';

// window.__recall is declared globally by tests/e2e/durability.spec.ts.

const CSP = "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; media-src 'self'";

const HOSTILE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" onload="console.log('RAN svg-onload')">
<script>console.log('RAN svg-script'); indexedDB.open('recall-meta');</script>
<rect width="10" height="10"/></svg>`;
const HOSTILE_HTML = `<!doctype html><title>x</title>
<script>console.log('RAN html-script'); document.title = 'RAN'; indexedDB.open('recall-meta');</script>
<img src="nope" onerror="console.log('RAN html-onerror')">`;

// A persistent profile, as an installed app has: WebKit refuses Blobs in IndexedDB in ephemeral
// (private-browsing-like) contexts, which Playwright uses by default.
const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({ playwright, browserName, launchOptions }, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'recall-media-profile-'));
    const context = await playwright[browserName].launchPersistentContext(dir, launchOptions);
    await use(context);
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  },
  page: async ({ context }, use) => {
    await use(context.pages()[0] ?? (await context.newPage()));
  },
});

let site: PagesServer;
test.beforeAll(async () => {
  site = await startPagesServer(DIST);
});
test.afterAll(async () => {
  await site.close();
});

async function ready(page: Page): Promise<void> {
  await page.goto(site.url);
  await waitForOfflineReady(page);
  await page.waitForFunction(() => window.__recall !== undefined);
}

function add(page: Page, name: string, data: string | number[]): Promise<unknown> {
  return page.evaluate(
    async ({ name, data }) => {
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : Uint8Array.from(data);
      return window.__recall?.call('media.add', { name, bytes });
    },
    { name, data },
  );
}

interface Fetched {
  status: number;
  headers: Record<string, string>;
  bytes: number[];
}

function get(page: Page, path: string, range?: string): Promise<Fetched> {
  return page.evaluate(
    async ({ path, range }) => {
      const response = await fetch(path, range ? { headers: { Range: range } } : {});
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headers[key] = value;
      });
      return { status: response.status, headers, bytes: [...new Uint8Array(await response.arrayBuffer())] };
    },
    { path, range },
  );
}

test('TC-094 media files with scripts never run as pages and carry the FR-135 headers', async ({ page, context }) => {
  await ready(page);
  expect(await add(page, 'x.svg', HOSTILE_SVG)).toEqual({
    storedName: 'x.svg',
    removed: ['event-handler', 'script'],
  });
  expect(await add(page, 'x.html', HOSTILE_HTML)).toEqual({ storedName: 'x.html', removed: [] });

  const svg = await get(page, 'media/x.svg');
  expect(svg.status).toBe(200);
  expect(svg.headers['content-type']).toBe('image/svg+xml');
  expect(svg.headers['content-security-policy']).toBe(CSP);
  expect(svg.headers['x-content-type-options']).toBe('nosniff');

  const html = await get(page, 'media/x.html');
  expect(html.status).toBe(200);
  expect(html.headers['content-type']).toBe('application/octet-stream');
  expect(html.headers['content-security-policy']).toBe(CSP);
  expect(html.headers['x-content-type-options']).toBe('nosniff');

  const ran: string[] = [];
  context.on('console', (message) => {
    if (message.text().startsWith('RAN')) ran.push(message.text());
  });

  // Opened as a page: the SVG renders in an opaque-origin sandbox without scripts.
  const svgPage = await context.newPage();
  const svgResponse = await svgPage.goto(`${site.url}media/x.svg`);
  expect(svgResponse?.headers()['content-security-policy']).toBe(CSP);
  expect(svgResponse?.headers()['x-content-type-options']).toBe('nosniff');
  await svgPage.waitForTimeout(300);
  // The sandboxed document has an opaque origin: if anything could run there, it could not reach app data.
  const origin = await svgPage.evaluate(() => self.origin).catch(() => 'no script access');
  expect(['null', 'no script access']).toContain(origin);
  const idb = await svgPage
    .evaluate(() => {
      try {
        indexedDB.open('recall-meta');
        return 'opened';
      } catch (error) {
        return (error as Error).name;
      }
    })
    .catch(() => 'no script access');
  expect(idb).not.toBe('opened');

  // The HTML file is octet-stream with nosniff: browsers download it instead of rendering it.
  const htmlPage = await context.newPage();
  const download = htmlPage.waitForEvent('download', { timeout: 5_000 }).catch(() => null);
  await htmlPage.goto(`${site.url}media/x.html`).catch(() => null);
  await download;
  await htmlPage.waitForTimeout(300);
  expect(await htmlPage.title().catch(() => '')).not.toBe('RAN');

  expect(ran).toEqual([]);
});

test('TC-145 a Range request for an audio file returns 206; a missing file returns 404', async ({ page }) => {
  await ready(page);
  const audio = Array.from({ length: 1000 }, (_, i) => i % 256);
  expect(await add(page, 'tone.mp3', audio)).toEqual({ storedName: 'tone.mp3', removed: [] });

  const part = await get(page, 'media/tone.mp3', 'bytes=100-199');
  expect(part.status).toBe(206);
  expect(part.headers['content-range']).toBe('bytes 100-199/1000');
  expect(part.headers['content-type']).toBe('audio/mpeg');
  expect(part.headers['content-security-policy']).toBe(CSP);
  expect(part.bytes).toEqual(audio.slice(100, 200));

  const tail = await get(page, 'media/tone.mp3', 'bytes=-10');
  expect(tail.status).toBe(206);
  expect(tail.headers['content-range']).toBe('bytes 990-999/1000');
  expect(tail.bytes).toEqual(audio.slice(990));

  const whole = await get(page, 'media/tone.mp3');
  expect(whole.status).toBe(200);
  expect(whole.headers['accept-ranges']).toBe('bytes');
  expect(whole.bytes).toEqual(audio);

  const missing = await get(page, 'media/missing.mp3');
  expect(missing.status).toBe(404);
  expect(missing.headers['content-security-policy']).toBe(CSP);
  expect(missing.headers['x-content-type-options']).toBe('nosniff');
});
