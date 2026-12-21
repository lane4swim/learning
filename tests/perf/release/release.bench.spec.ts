// TC-080…TC-082 (NFR-PERF-001, -002, -004, -006, -007; plan IU-050): the release budgets on DS-06,
// measured through the screens of the `--mode e2e` build (service worker and test hook), which the
// perf run previews on the port after the dev server. Runs only in `npm run perf`. Figures go to
// docs/perf/release-1.md; the owner records the iPhone figures with bench.html (SC-4, D-22).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { CSV_ROWS, MEDIA_MB, csvFile, ds06File, megabytes, restoreFile } from './data';
import { HeapSampler, type HeapPeak } from './memory';
import { summarise, timeClick, type Timing } from './timing';

/**
 * A persistent profile, as an installed app has (and WebKit needs for Blobs in IndexedDB). With
 * RECALL_PERF_PROFILE=<dir> the profile is kept, so a second run of TC-080 skips the DS-06 restore.
 */
const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({ playwright, browserName, launchOptions, baseURL }, use, info) => {
    const keep = process.env.RECALL_PERF_PROFILE;
    const dir = keep
      ? join(keep, `${browserName}-${info.title.slice(0, 6)}`)
      : mkdtempSync(join(tmpdir(), 'recall-perf-'));
    const context = await playwright[browserName].launchPersistentContext(dir, {
      ...launchOptions,
      ...(baseURL === undefined ? {} : { baseURL }),
    });
    await use(context);
    await context.close();
    if (!keep) rmSync(dir, { recursive: true, force: true });
  },
  page: async ({ context }, use) => {
    await use(context.pages()[0] ?? (await context.newPage()));
  },
});

const RELEASE_URL = `http://localhost:${String(Number(process.env.E2E_PORT ?? 4173) + 1)}/learning/`;
test.use({ baseURL: RELEASE_URL });
// In order, one at a time (timings must not overlap), and a missed budget does not skip the rest.
test.describe.configure({ mode: 'default' });
test.setTimeout(90 * 60_000);

const report = (name: string, value: unknown): void => {
  console.log(`[release-bench] ${name} ${JSON.stringify(value)}`);
};

async function openApp(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
}

/** Restores a backup file through the import screen; returns the seconds from confirm to report. */
async function restore(page: Page, path: string): Promise<number> {
  await page.goto('./import');
  await page.getByLabel('Choose a file').setInputFiles(path);
  await page.getByRole('button', { name: 'Restore this backup' }).click({ timeout: 120_000 });
  const confirm = page.getByRole('dialog', { name: 'Replace your collection?' });
  const start = Date.now();
  await confirm.getByRole('button', { name: 'Replace collection' }).click();
  await expect(page.getByRole('region', { name: 'Restore finished' })).toBeVisible({ timeout: 60 * 60_000 });
  return (Date.now() - start) / 1000;
}

function attach(
  info: { attach: (n: string, o: { body: string; contentType: string }) => Promise<void> },
  data: unknown,
) {
  return info.attach('release.json', { body: JSON.stringify(data, null, 2), contentType: 'application/json' });
}

test('TC-080 DS-06: answer latency, cold start to deck list, statistics screen', async ({ page }, info) => {
  const file = await ds06File();
  await openApp(page);
  const cards = (await page.evaluate(() => window.__recall?.call('search.run', { query: 'deck:*', limit: 0 }))) as {
    total: number;
  };
  // A kept profile (RECALL_PERF_PROFILE) already holds DS-06.
  const restoreSeconds = cards.total === 200_000 ? null : await restore(page, file);
  report('ds06.restore', { seconds: restoreSeconds, mb: megabytes(file) });
  const timings: Timing[] = [];

  // NFR-PERF-007: the statistics screen (precomputed aggregates) within 2 s (D-71), 2M revlog.
  const stats: number[] = [];
  let firstStats = 0;
  for (let i = 0; i < 6; i += 1) {
    await page.goto('./about');
    await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
    const ms = await timeClick(
      page,
      'nav a[href$="/stats"]',
      [{ selector: 'main', text: '200,000 cards in total.' }, { selector: 'main figure svg' }],
      30 * 60_000,
    );
    // The first visit also loads the chart chunk; recorded apart.
    if (i === 0) firstStats = ms;
    else stats.push(ms);
    report('stats.visit', { i, ms: Math.round(ms) });
  }
  timings.push(summarise('NFR-PERF-007 statistics screen (ms)', stats, 2000));
  report('summary', timings.at(-1));

  // NFR-PERF-002: cold start, installed and cached (service worker controls the page), deck list
  // with its counts visible. The time is the page's own clock from navigation start.
  await page.addInitScript(() => {
    const w = window as unknown as { __deckListAt?: number };
    const check = (): boolean => {
      const item = document.querySelector('ul.deck-tree > li [role="group"]');
      if (item && w.__deckListAt === undefined) w.__deckListAt = performance.now();
      return item !== null;
    };
    new MutationObserver((_, observer) => {
      if (check()) observer.disconnect();
    }).observe(document, { subtree: true, childList: true });
  });
  const starts: number[] = [];
  for (let i = 0; i < 11; i += 1) {
    await page.goto('./');
    await page.waitForFunction(
      () => (window as unknown as { __deckListAt?: number }).__deckListAt !== undefined,
      null,
      {
        timeout: 10 * 60_000,
      },
    );
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    const at = await page.evaluate(() => (window as unknown as { __deckListAt: number }).__deckListAt);
    if (i > 0) starts.push(at);
    report('start.load', { i, ms: Math.round(at) });
  }
  timings.push(summarise('NFR-PERF-002 cold start to deck list (ms)', starts, 2000));
  report('summary', timings.at(-1));

  // NFR-PERF-001: rating → next card's front rendered, on the largest deck of DS-06.
  await page.getByRole('link', { name: 'Languages', exact: true }).click();
  await page.getByRole('link', { name: 'Study now' }).click();
  const answers: number[] = [];
  const reveals: number[] = [];
  for (let i = 0; i < 53; i += 1) {
    await expect(page.locator('.study__show')).toBeVisible({ timeout: 60_000 });
    // Show answer → rating buttons (not budgeted; recorded because the answer side is part of a review).
    const reveal = await timeClick(page, '.study__show', [{ selector: '.study__rating--3' }], 60_000);
    const ms = await timeClick(page, '.study__rating--3', [{ selector: '.study__show' }], 60_000);
    report('answer', { i, reveal: Math.round(reveal), ms: Math.round(ms) });
    if (i >= 3) {
      answers.push(ms); // three warm-up answers
      reveals.push(reveal);
    }
  }
  report('reveal', summarise('show answer (ms, not budgeted)', reveals, Infinity));
  timings.push(summarise('NFR-PERF-001 answer latency (ms)', answers, 100));

  for (const t of timings) report(t.name, { p50: t.p50, p95: t.p95, budget: t.budget });
  report('stats.first', { ms: Math.round(firstStats) });
  await attach(info, { restoreSeconds, firstStatsMs: Math.round(firstStats), timings });
  for (const t of timings) expect.soft(t.p95, t.name).toBeLessThanOrEqual(t.budget);
});

test('TC-081 NFR-PERF-004: a 30k-row CSV imports within 20 s', async ({ page }, info) => {
  const path = csvFile();
  await openApp(page);
  await page.goto('./import');
  await page.getByLabel('Choose a file').setInputFiles(path);
  const start = Date.now();
  await page.getByRole('button', { name: /^Import$/ }).click();
  await expect(page.getByRole('region', { name: 'Import finished' })).toBeVisible({ timeout: 5 * 60_000 });
  const seconds = (Date.now() - start) / 1000;
  const total = (await page.evaluate(() =>
    window.__recall?.call('search.run', { query: 'deck:"CSV perf"', limit: 0 }),
  )) as {
    total: number;
  };
  report('csv.import', { rows: CSV_ROWS, seconds, cards: total.total });
  await attach(info, { rows: CSV_ROWS, seconds });
  expect(total.total).toBe(CSV_ROWS);
  expect.soft(seconds, 'NFR-PERF-004 CSV import (s)').toBeLessThanOrEqual(20);
});

test('TC-082 NFR-PERF-004/006: restore 50k cards and 500k revlog within 60 s; peak memory of restore and backup', async ({
  page,
  browserName,
}, info) => {
  await openApp(page);
  // Throughput, without media (NFR-PERF-004).
  const plain = await restoreFile(0);
  const seconds = await restore(page, plain);
  report('restore.50k', { seconds, mb: megabytes(plain) });

  // Memory, with media (NFR-PERF-006): restore, then create a backup with media on the backups screen.
  const withMedia = MEDIA_MB > 0 ? await restoreFile(MEDIA_MB) : plain;
  let sampler = await HeapSampler.start(page, browserName);
  const mediaSeconds = await restore(page, withMedia);
  const restorePeak: HeapPeak | null = sampler ? await sampler.stop() : null;

  await page.goto('./backups');
  const local = page.getByRole('region', { name: 'Local backups' });
  await local.getByRole('checkbox', { name: 'Include images and audio' }).check();
  sampler = await HeapSampler.start(page, browserName);
  const backupStart = Date.now();
  await local.getByRole('button', { name: 'Create backup' }).click();
  await expect(page.getByText('Backup created.')).toBeVisible({ timeout: 60 * 60_000 });
  const backupSeconds = (Date.now() - backupStart) / 1000;
  const backupPeak: HeapPeak | null = sampler ? await sampler.stop() : null;

  const result = {
    restore: { seconds, mb: megabytes(plain) },
    media: { mb: MEDIA_MB, file: megabytes(withMedia), restoreSeconds: mediaSeconds, backupSeconds },
    restorePeak,
    backupPeak,
  };
  report('restore.memory', result);
  await attach(info, result);
  expect.soft(seconds, 'NFR-PERF-004 restore 50k cards / 500k revlog (s)').toBeLessThanOrEqual(60);
  for (const [name, peak] of [
    ['restore', restorePeak],
    ['backup', backupPeak],
  ] as const) {
    if (!peak) continue; // the engine reports no heap figures
    expect(peak.workers, `${name}: the worker heap was sampled`).toBeGreaterThan(0);
    expect.soft(peak.peakMb, `NFR-PERF-006 peak JS heap during ${name} (MB)`).toBeLessThanOrEqual(300);
  }
});
