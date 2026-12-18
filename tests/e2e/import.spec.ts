// TC-204 (AC-IU-013-4; SCR-010, SCR-011, UC-001, UC-003, FR-017, FR-018): the import journey in
// the browser: a DS-01 text file with its # headers, a v1 backup restored after confirmation, an
// import cancelled midway that leaves the collection unchanged, and the reports with their links.
// Runs against the `--mode e2e` build: window.__recall (declared in tests/e2e/durability.spec.ts)
// reads the collection.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';

// A persistent profile, as an installed app has: WebKit refuses Blobs in IndexedDB in ephemeral
// (private-browsing-like) contexts, which Playwright uses by default, and the v1 backup has media.
const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({ playwright, browserName, launchOptions, baseURL }, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'recall-import-profile-'));
    const context = await playwright[browserName].launchPersistentContext(dir, {
      ...launchOptions,
      ...(baseURL === undefined ? {} : { baseURL }),
    });
    await use(context);
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  },
  page: async ({ context }, use) => {
    await use(context.pages()[0] ?? (await context.newPage()));
  },
});

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const TEXT = 'tests/fixtures/text/anki-notes-all-headers.txt';
const BACKUP = 'tests/fixtures/backup/v1/basic.recall';

async function openImport(page: Page): Promise<void> {
  await page.goto('./import');
  await expect(page.getByRole('heading', { level: 2, name: 'Import' })).toBeVisible();
  await page.waitForFunction(() => window.__recall !== undefined);
}

function stats(page: Page): Promise<{ notes: number; cards: number }> {
  return page.evaluate(async () => {
    const opened = (await window.__recall?.call('collection.open')) as { stats: { notes: number; cards: number } };
    return { notes: opened.stats.notes, cards: opened.stats.cards };
  });
}

async function axe(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

test('TC-204 a DS-01 text file imports with its # headers and shows the report', async ({ page }) => {
  await openImport(page);
  await page.getByLabel('Choose a file').setInputFiles(TEXT);
  const preview = page.getByRole('table', { name: 'Preview' });
  await expect(preview.getByRole('row')).toHaveCount(5);
  await expect(page.getByRole('combobox', { name: 'Column 1' })).toHaveValue('guid');
  await expect(page.getByRole('combobox', { name: 'Column 2' })).toHaveValue('notetype');
  await expect(page.getByRole('combobox', { name: 'Column 3' })).toHaveValue('deck');
  await expect(page.getByRole('combobox', { name: 'Column 6' })).toHaveValue('tags');
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: /^Import$/ }).click();
  const report = page.getByRole('region', { name: 'Import finished' });
  await expect(report).toBeVisible();
  await expect(report.getByTestId('count-added')).toHaveText('4');
  await expect(report.getByTestId('count-cards')).toHaveText('6');
  await expect(report.getByTestId('count-decksCreated')).toHaveText('3');
  await expect(report.getByRole('link', { name: 'Show the cards added today' })).toHaveAttribute(
    'href',
    '/learning/browse?q=added%3A1',
  );
  expect(await axe(page)).toEqual([]);
  expect(await stats(page)).toEqual({ notes: 4, cards: 6 });
});

test('TC-204 a v1 backup is restored after confirmation', async ({ page }) => {
  await openImport(page);
  await page.getByLabel('Choose a file').setInputFiles(BACKUP);
  const summary = page.getByRole('region', { name: 'Backup file' });
  await expect(summary).toContainText('Includes media');
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Restore this backup' }).click();
  const dialog = page.getByRole('dialog', { name: 'Replace your collection?' });
  await expect(dialog).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Replace collection' }).click();
  const report = page.getByRole('region', { name: 'Restore finished' });
  await expect(report).toBeVisible();
  await expect(report.getByTestId('count-notes')).toHaveText('3');
  await expect(report.getByTestId('count-media')).toHaveText('2');
  expect(await stats(page)).toEqual({ notes: 3, cards: 4 });
  // The restored collection is what the other screens load now.
  await report.getByRole('link', { name: 'Go to the decks' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Decks' })).toBeVisible();
});

test('TC-204 an import cancelled midway leaves the collection unchanged', async ({ page }) => {
  await openImport(page);
  const before = await stats(page);
  const rows = Array.from({ length: 150_000 }, (_, i) => `front ${String(i)}\tback ${String(i)}`).join('\n');
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'large.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(`#separator:tab\n#html:false\n${rows}\n`),
  });
  await expect(page.getByRole('table', { name: 'Preview' })).toBeVisible();
  await page.getByRole('button', { name: /^Import$/ }).click();
  await expect(page.getByRole('progressbar', { name: 'Import progress' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status')).toContainText('Import cancelled. Nothing was changed.');
  expect(await stats(page)).toEqual(before);
});

test('TC-204 the picker and the mapping pass axe in dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openImport(page);
  expect(await axe(page)).toEqual([]);
  await page.getByLabel('Choose a file').setInputFiles(TEXT);
  await expect(page.getByRole('table', { name: 'Preview' })).toBeVisible();
  expect(await axe(page)).toEqual([]);
});
