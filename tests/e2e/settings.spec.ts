// TC-238 (AC-IU-052-2…4; SCR-013, FR-007, FR-008, FR-120, FR-121, API-026): the settings screen.
// Theme and language persist across a reload; the storage section shows persistence and usage; the
// wipe needs the typed confirmation word, then deletes recall-<id>, recall-backups, recall-meta and
// the user-data caches, and the app restarts empty with the welcome card; axe finds nothing in
// either theme. Runs against the `--mode e2e` build: window.__recall (declared in
// tests/e2e/durability.spec.ts) seeds the collection and a backup.
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';

// A persistent profile, as an installed app has: WebKit refuses Blobs in IndexedDB in ephemeral
// contexts, which Playwright uses by default, and the seeded backup has media (as in export.spec).
const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({ playwright, browserName, launchOptions, baseURL }, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'recall-settings-profile-'));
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
const FIXTURE = 'tests/fixtures/backup/v1/basic.recall';

async function openSettings(page: Page): Promise<void> {
  await page.goto('./settings');
  await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
  await page.waitForFunction(() => window.__recall !== undefined);
}

test('TC-238 theme and language persist across a reload; storage shows persistence and usage', async ({ page }) => {
  await openSettings(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Settings' })).toBeVisible();

  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('combobox', { name: 'Language' }).selectOption('de');
  await expect(page.getByRole('heading', { level: 2, name: 'Einstellungen' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'Einstellungen' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('radio', { name: 'Dunkel' })).toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Sprache' })).toHaveValue('de');

  // Storage (FR-007, FR-008): persistence either way, and usage of quota from storage.status.
  await expect(page.getByTestId('storage-persistence')).toHaveText(/Der Speicher (ist dauerhaft|kann geräumt werden)/);
  await expect(page.getByTestId('storage-usage')).toHaveText(/MB von .* MB belegt|meldet die Speichernutzung nicht/);

  // The settings live in the collection: they hold even without the localStorage mirror.
  await page.evaluate(() => {
    localStorage.clear();
  });
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'Einstellungen' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

async function seedCollectionAndBackup(page: Page): Promise<{ databases: string[]; caches: string[] }> {
  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);
  const bytes = [...(await readFile(FIXTURE))];
  await page.evaluate(async (data) => {
    const file = new File([Uint8Array.from(data)], 'basic.recall', { type: 'application/zip' });
    await window.__recall?.call('import.run', { kind: 'backup', file });
    await window.__recall?.call('backup.create', { includeMedia: true });
    const cache = await caches.open('recall-user-data-test');
    await cache.put('/user-data-test', new Response('x'));
    localStorage.setItem('recall.theme', 'dark');
  }, bytes);
  const before = await storageNames(page);
  expect(before.databases).toEqual(expect.arrayContaining(['recall-meta', 'recall-backups']));
  expect(collectionDatabases(before.databases)).toHaveLength(1);
  expect(before.caches).toContain('recall-user-data-test');
  return before;
}

function storageNames(page: Page): Promise<{ databases: string[]; caches: string[] }> {
  return page.evaluate(async () => ({
    databases: (await indexedDB.databases()).map((db) => db.name ?? '').filter((name) => name.startsWith('recall-')),
    caches: await caches.keys(),
  }));
}

const collectionDatabases = (names: readonly string[]): string[] =>
  names.filter((name) => name.startsWith('recall-') && name !== 'recall-meta' && name !== 'recall-backups');

test('TC-238 collection.wipe deletes every recall database and the user-data caches, keeping the precache', async ({
  page,
}) => {
  const before = await seedCollectionAndBackup(page);
  expect(await page.evaluate(() => window.__recall?.call('collection.wipe', {}))).toEqual({});
  const after = await storageNames(page);
  expect(after.databases).toEqual([]);
  expect(after.caches.filter((name) => !name.startsWith('recall-precache-'))).toEqual([]);
  expect(after.caches).toEqual(before.caches.filter((name) => name.startsWith('recall-precache-')));
});

test('TC-238 the wipe needs the typed word, then the app restarts empty with the welcome card', async ({ page }) => {
  const before = await seedCollectionAndBackup(page);
  await openSettings(page);
  await page.getByRole('button', { name: 'Delete all data…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete all data' });
  const confirm = dialog.getByRole('button', { name: 'Delete everything' });
  const word = dialog.getByRole('textbox', { name: 'Type DELETE to confirm' });
  await expect(confirm).toBeDisabled();
  await word.fill('DELET');
  await expect(confirm).toBeDisabled();
  await word.fill('DELETE');
  await confirm.click();

  await expect(page.getByRole('heading', { name: 'Welcome to Recall' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  const after = await storageNames(page);
  // The restarted app opens a new, empty collection; the old one, its backups and the user cache are gone.
  expect(collectionDatabases(after.databases)).not.toContain(collectionDatabases(before.databases)[0]);
  expect(after.caches).not.toContain('recall-user-data-test');
  const backups = await page.evaluate(() => window.__recall?.call('backup.list'));
  expect(backups).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('recall.theme'))).not.toBe('dark');
});

test('TC-238 the statistics colours follow the chosen theme, not the device', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);
  const bytes = [...(await readFile(FIXTURE))];
  await page.evaluate(async (data) => {
    const file = new File([Uint8Array.from(data)], 'basic.recall', { type: 'application/zip' });
    await window.__recall?.call('import.run', { kind: 'backup', file });
  }, bytes);
  const swatch = page.locator('.stats__swatch--1').first();

  // Light theme on a dark device: the light colours (#2b6cb0).
  await openSettings(page);
  await page.getByRole('radio', { name: 'Light' }).check();
  await page.goto('./stats');
  await expect(swatch).toHaveCSS('background-color', 'rgb(43, 108, 176)');

  // Dark theme on a light device: the dark colours (#7fb0f0).
  await page.emulateMedia({ colorScheme: 'light' });
  await openSettings(page);
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.goto('./stats');
  await expect(swatch).toHaveCSS('background-color', 'rgb(127, 176, 240)');
});

for (const theme of ['light', 'dark'] as const) {
  test(`TC-238 the settings screen has no axe violations in the ${theme} theme`, async ({ page }) => {
    // As in the frame's axe test (TC-124): without motion, the colours switch at once instead of
    // transitioning (--transition-fast), so axe does not sample a blend of the two themes.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openSettings(page);
    await page.getByRole('radio', { name: theme === 'light' ? 'Light' : 'Dark' }).check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.getByTestId('storage-usage')).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(results.violations).toEqual([]);

    await page.getByRole('button', { name: 'Delete all data…' }).click();
    await expect(page.getByRole('dialog', { name: 'Delete all data' })).toBeVisible();
    const dialog = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(dialog.violations).toEqual([]);
  });
}
