// TC-258 (NFR-PERF-005, D-81; plan IU-053): motivation.today ≤ the deck list's decks.tree time +
// 100 ms and motivation.forecast ≤ 2 s on DS-06 (200k cards, 2M revlog), called through the test
// hook of the `--mode e2e` build that the perf run previews. Runs only in `npm run perf`. With
// RECALL_PERF_PROFILE=<dir> the restored profile is kept between runs (as TC-080 does).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { ds06File } from '../release/data';
import { summarise, type Timing } from '../release/timing';

const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({ playwright, browserName, launchOptions, baseURL }, use) => {
    const keep = process.env.RECALL_PERF_PROFILE;
    const dir = keep ? join(keep, `${browserName}-TC-258`) : mkdtempSync(join(tmpdir(), 'recall-perf-'));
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
test.setTimeout(90 * 60_000);

const report = (name: string, value: unknown): void => {
  console.log(`[motivation-bench] ${name} ${JSON.stringify(value)}`);
};

async function restoreDs06(page: Page): Promise<void> {
  await page.goto('./import');
  await page.getByLabel('Choose a file').setInputFiles(await ds06File());
  await page.getByRole('button', { name: 'Restore this backup' }).click({ timeout: 120_000 });
  await page
    .getByRole('dialog', { name: 'Replace your collection?' })
    .getByRole('button', { name: 'Replace collection' })
    .click();
  await expect(page.getByRole('region', { name: 'Restore finished' })).toBeVisible({ timeout: 60 * 60_000 });
}

async function time(page: Page, method: string, params: unknown, runs: number): Promise<number[]> {
  const out: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const ms = await page.evaluate(
      async ([m, p]) => {
        const start = performance.now();
        await window.__recall?.call(m, p);
        return performance.now() - start;
      },
      [method, params] as const,
    );
    out.push(ms);
    report(method, { i, ms: Math.round(ms) });
  }
  return out.slice(1); // the first call warms the connection and the deck reads
}

test('TC-258 motivation.today and motivation.forecast on DS-06', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);
  // The page opens the collection at start; the deck list heading shows once it is open.
  await expect(page.getByRole('heading', { level: 2 })).toBeVisible({ timeout: 120_000 });
  const cards = (await page.evaluate(() => window.__recall?.call('search.run', { query: 'deck:*', limit: 0 }))) as {
    total: number;
  };
  if (cards.total !== 200_000) await restoreDs06(page);
  const now = await page.evaluate(() => Date.now());
  // D-81: motivation.today sums the deck tree's counts (BR-072), so its budget is the deck list's
  // own decks.tree time on the same machine + 100 ms; the forecast reads the cards once, like the
  // first stats.get, and gets NFR-PERF-007's 2 s.
  const tree = summarise('baseline decks.tree (ms)', await time(page, 'decks.tree', { now }, 6), Infinity);
  const timings: Timing[] = [
    tree,
    summarise('motivation.today (ms)', await time(page, 'motivation.today', { now }, 11), tree.p95 + 100),
    summarise('motivation.forecast (ms)', await time(page, 'motivation.forecast', { now }, 6), 2000),
    // Recorded only: stats.get, whose card panels are cached after the first call (#62).
    summarise('baseline stats.get 1m (ms)', await time(page, 'stats.get', { range: '1m' }, 6), Infinity),
  ];
  for (const t of timings) report(t.name, { p50: t.p50, p95: t.p95, budget: t.budget });
  for (const t of timings) expect.soft(t.p95, t.name).toBeLessThanOrEqual(t.budget);
});
