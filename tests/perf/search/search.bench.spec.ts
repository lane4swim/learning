// TC-188 (spike) and TC-054 (budgets) on DS-06: runs only in the `perf` Playwright project
// (`npm run perf`), never in the default e2e run. Figures go to docs/perf/search-spike.md.
import { expect, test } from '@playwright/test';
import { FULL_SCAN_QUERY, type Timing } from './queries';

test.describe.configure({ mode: 'serial' });
test.setTimeout(30 * 60_000);

test('TC-188 spike: raw index-backed and free-text reads on DS-06', async ({ page }, info) => {
  await page.goto('tests/perf/search/bench.html');
  await page.evaluate(() => window.recallBench.load());
  const timings = await page.evaluate(() => window.recallBench.spike(10));
  await info.attach('spike.json', { body: JSON.stringify(timings, null, 2), contentType: 'application/json' });
  console.log(JSON.stringify(timings.map(({ name, p50, p95, result }: Timing) => ({ name, p50, p95, result }))));
  for (const timing of timings) expect(timing.runs).toHaveLength(10);
});

test('TC-054 first page p95 on DS-06: index-backed ≤ 500 ms, free text ≤ 1.5 s', async ({ page }, info) => {
  await page.goto('tests/perf/search/bench.html');
  await page.evaluate(() => window.recallBench.load());
  const timings = await page.evaluate(() => window.recallBench.search(20));
  await info.attach('search.json', { body: JSON.stringify(timings, null, 2), contentType: 'application/json' });
  console.log(JSON.stringify(timings.map(({ name, p50, p95, result }: Timing) => ({ name, p50, p95, result }))));
  for (const { name, p95, result } of timings) {
    if (name.startsWith('index:')) expect.soft(p95, name).toBeLessThanOrEqual(500);
    if (name.startsWith('text:')) expect.soft(p95, name).toBeLessThanOrEqual(1500);
    if (name.startsWith('index:') || name.startsWith('text:')) expect.soft(result, `${name} fills a page`).toBe(200);
  }
  // The worst case (no match: every note is read) is recorded, not asserted; see docs/perf/search-spike.md.
  expect(timings.some((t) => t.name === `full scan: ${FULL_SCAN_QUERY}`)).toBe(true);
});
