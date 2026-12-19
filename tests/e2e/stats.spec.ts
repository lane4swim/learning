// TC-235 (SCR-009, NFR-PERF-005, US-015): the statistics screen for DS-02 renders every panel with
// text alternatives, switches scope and range, and loads the chart chunk only when it opens; axe
// is clean in light and dark. Plan IU-048.
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const CHARTS_CHUNK = /\/assets\/charts-[^/]*\.js$/;
const PANELS = ['Today', 'Forecast', 'Reviews', 'Calendar', 'Card counts', 'Intervals', 'Ease and difficulty'];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const describe = (v: { id: string; nodes: Array<{ target: unknown[] }> }) =>
  `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`;

async function restoreDs02(page: Page): Promise<void> {
  const bytes = [...readFileSync(join(process.cwd(), 'tests/fixtures/ds02/ds02.recall'))];
  await page.evaluate(async (data) => {
    const file = new File([Uint8Array.from(data)], 'ds02.recall', { type: 'application/zip' });
    await window.__recall?.call('import.run', { kind: 'backup', file, options: {} });
  }, bytes);
}

test('TC-235 statistics screen for DS-02', async ({ page }) => {
  test.setTimeout(120_000);
  const chunks: string[] = [];
  page.on('request', (request) => {
    if (CHARTS_CHUNK.test(new URL(request.url()).pathname)) chunks.push(request.url());
  });
  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);
  await restoreDs02(page);
  expect(chunks, 'no chart code before the statistics screen').toEqual([]);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./stats');
  await expect(page.getByRole('heading', { level: 2, name: 'Statistics' })).toBeVisible();
  for (const name of PANELS) await expect(page.getByRole('region', { name })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Card counts' })).toContainText('7,009 cards in total.');
  await expect(page.getByRole('region', { name: 'Forecast' }).getByRole('img')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Calendar' }).getByRole('img')).toBeVisible();
  expect(chunks.length, 'the chart chunk loads with the screen').toBeGreaterThan(0);

  // Every chart has a text alternative: a label on the image and a data table.
  for (const img of await page.locator('figure svg[role="img"]').all()) {
    expect(await img.getAttribute('aria-label')).toMatch(/\S/);
  }
  expect(await page.locator('figure table').count()).toBeGreaterThanOrEqual(5);

  // Range switch: the forecast covers three months.
  await page.getByRole('radio', { name: '3 months' }).check();
  await expect(page.getByRole('region', { name: 'Forecast' }).locator('table tbody tr')).toHaveCount(90);

  // Scope: one deck (DS-02 has several top-level decks).
  const scope = page.getByLabel('Scope');
  const deckOption = await scope.locator('option').nth(1).textContent();
  await scope.selectOption({ index: 1 });
  await expect(page.getByRole('region', { name: 'Card counts' })).not.toContainText('7,009 cards in total.');
  expect(deckOption).toMatch(/\S/);

  const light = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(light.violations.map(describe)).toEqual([]);
  // Switch before loading (as TC-124 does): colour transitions would otherwise be caught mid-way.
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.getByRole('region', { name: 'Calendar' }).getByRole('img')).toBeVisible();
  const dark = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(dark.violations.map(describe)).toEqual([]);
});
