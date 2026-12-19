// TC-229 (AC-IU-046-2; FR-102, NFR-PERF-003): over a DS-06-sized collection (100 000 notes,
// 200 000 cards) the result list scrolls with a p95 frame time ≤ 20 ms in Chromium
// (requestAnimationFrame timing), pages load on demand while scrolling, selection works across
// pages and a column sort reorders. The collection is DS-06 with a short review log, generated
// here and restored through import.run; Chromium only (frame timing).
import { expect, test } from '@playwright/test';
import { DS06, datasetBytes } from '../../../tools/gen-collections/collection';

test.skip(({ browserName }) => browserName !== 'chromium', 'frame timing is measured in Chromium');
test.use({ serviceWorkers: 'block' });
test.setTimeout(10 * 60_000);

let backup: Buffer;
test.beforeAll(async () => {
  test.setTimeout(5 * 60_000);
  const { bytes } = await datasetBytes({ ...DS06, name: 'ds06-browse', revlog: 20_000 });
  backup = Buffer.from(bytes);
});

test('TC-229 the result list scrolls smoothly over 200 000 cards and loads pages on demand', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route('**/__tc229.recall', (route) => route.fulfill({ body: backup, contentType: 'application/zip' }));
  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);
  const restored = await page.evaluate(async () => {
    const blob = await (await fetch('__tc229.recall')).blob();
    const file = new File([blob], 'ds06.recall', { type: 'application/zip' });
    await window.__recall?.call('import.run', { kind: 'backup', file });
    // The first search waits for the work the worker does after a restore; the list is timed after it.
    await window.__recall?.call('search.run', { query: '', limit: 200 });
    return ((await window.__recall?.call('search.run', { query: '', limit: 0 })) as { total: number }).total;
  });
  expect(restored).toBe(200_000);

  await page.goto('./browse?q=');
  const grid = page.getByRole('grid', { name: 'Results' });
  await expect(grid).toHaveAttribute('aria-rowcount', '200001', { timeout: 60_000 });
  const rows = grid.locator('[role="row"][aria-rowindex]:not([aria-rowindex="1"])');
  await expect(rows.first()).not.toContainText('Loading', { timeout: 30_000 });

  // Scroll through 60 000 rows over about 4 seconds and time every frame.
  const frames = await page.evaluate(async () => {
    const scroller = document.querySelector<HTMLElement>('[data-testid="virtual-table-scroller"]');
    if (!scroller) throw new Error('no scroller');
    const deltas: number[] = [];
    let last = performance.now();
    for (let i = 0; i < 240; i += 1) {
      scroller.scrollTop += 10_000;
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
      const now = performance.now();
      deltas.push(now - last);
      last = now;
    }
    return deltas;
  });
  const sorted = [...frames].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? Infinity;
  console.log(`TC-229 frame time p50 ${String(sorted[sorted.length >> 1])} ms, p95 ${String(p95)} ms`);
  expect(p95).toBeLessThanOrEqual(20);

  // The rows in view load on demand.
  await expect(rows.first()).not.toContainText('Loading', { timeout: 60_000 });
  const firstIndex = Number(await rows.first().getAttribute('aria-rowindex'));
  expect(firstIndex).toBeGreaterThan(20_000);

  // Selection across pages: a row in view, then Shift+click a row a few pages further down.
  const anchor = rows.nth(10);
  const anchorIndex = Number(await anchor.getAttribute('aria-rowindex'));
  await anchor.locator('[role="gridcell"][data-column="sortField"]').click();
  await expect(page.getByText('1 selected')).toBeVisible();
  await page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>('[data-testid="virtual-table-scroller"]');
    if (scroller) scroller.scrollTop += 44 * 1000;
  });
  // Wait until the table has re-rendered at the new position before reading a row index.
  await expect
    .poll(async () => Number(await rows.first().getAttribute('aria-rowindex')), { timeout: 10_000 })
    .toBeGreaterThan(anchorIndex + 900);
  await expect(rows.first()).not.toContainText('Loading', { timeout: 60_000 });
  const target = rows.nth(10);
  const targetIndex = Number(await target.getAttribute('aria-rowindex'));
  await target.locator('[role="gridcell"][data-column="sortField"]').click({ modifiers: ['Shift'] });
  const selected = targetIndex - anchorIndex + 1;
  expect(selected).toBeGreaterThan(400);
  await expect(page.getByText(`${selected.toLocaleString('en')} selected`)).toBeVisible();

  // A column sort reorders from the top.
  await page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>('[data-testid="virtual-table-scroller"]');
    if (scroller) scroller.scrollTop = 0;
  });
  const cells = rows.locator('[role="gridcell"][data-column="sortField"]');
  await expect(cells.first()).not.toHaveText('', { timeout: 30_000 });
  await grid.getByRole('button', { name: /Sort field/ }).click();
  await expect(grid.getByRole('columnheader', { name: /Sort field/ })).toHaveAttribute('aria-sort', 'ascending');
  await expect(rows.first()).not.toContainText('Loading', { timeout: 60_000 });
  const expected = await page.evaluate(async () => {
    const result = (await window.__recall?.call('search.run', {
      query: '',
      sort: { column: 'sortField', desc: false },
      limit: 5,
    })) as { rows: Array<{ sortField: string | number }> };
    return result.rows.map((row) => String(row.sortField));
  });
  expect((await cells.allTextContents()).slice(0, 5)).toEqual(expected);
});
