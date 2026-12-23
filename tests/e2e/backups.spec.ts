// TC-236 (AC-IU-049-3; SCR-014, FR-009, FR-054, FR-117, FR-118, US-014): on the backups screen the
// user creates a backup, sees it listed, downloads and restores it, runs Check collection and Check
// media and sees their reports; when no backup file was saved for 30 days the reminder banner
// appears and saves one. axe is clean. The save picker and the share sheet are removed before the
// page loads, so every engine takes the <a download> path. Plan IU-049.
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';

// A persistent profile, as an installed app has: WebKit refuses Blobs in IndexedDB in ephemeral
// contexts, and backups and media are Blobs.
const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({ playwright, browserName, launchOptions, baseURL }, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'recall-backups-profile-'));
    const context = await playwright[browserName].launchPersistentContext(dir, {
      ...launchOptions,
      ...(baseURL === undefined ? {} : { baseURL }),
      acceptDownloads: true,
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
const DAY_MS = 86_400_000;

async function axe(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

async function seed(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const target = window as unknown as Record<string, unknown>;
    delete target.showSaveFilePicker;
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);
  const bytes = [...(await readFile(FIXTURE))];
  await page.evaluate(async (data) => {
    const file = new File([Uint8Array.from(data)], 'basic.recall', { type: 'application/zip' });
    await window.__recall?.call('import.run', { kind: 'backup', file });
    await window.__recall?.call('media.add', { name: 'unused.png', bytes: new Uint8Array([137, 80, 78, 71]) });
  }, bytes);
}

/** Moves the backup-file reminder 31 days back: no file saved since then (FR-118). */
async function backdateReminder(page: Page): Promise<void> {
  await page.evaluate(
    async (since) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('recall-backups');
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          reject(request.error ?? new Error('open failed'));
        };
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('state', 'readwrite');
        tx.objectStore('state').put({ since, lastSaved: null, lastError: null }, 'status');
        tx.oncomplete = () => {
          resolve();
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error('write failed'));
        };
      });
      db.close();
    },
    Date.now() - 31 * DAY_MS,
  );
}

test('TC-236 backups screen: create, download, restore, check collection and media, reminder', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./backups');
  await expect(page.getByRole('heading', { level: 2, name: 'Backups' })).toBeVisible();
  const local = page.getByRole('region', { name: 'Local backups' });
  await expect(local).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // Create (with media, so that the restore below keeps the files): the new backup is listed.
  const before = await local.getByRole('listitem').count();
  await local.getByRole('checkbox', { name: 'Include images and audio' }).check();
  await local.getByRole('button', { name: 'Create backup' }).click();
  await expect(page.getByText('Backup created.')).toBeVisible();
  await expect(local.getByRole('listitem')).toHaveCount(before + 1);
  await expect(local.getByRole('listitem').first()).toContainText('Manual');
  await expect(local.getByRole('listitem').first()).toContainText('with media');

  // Download: a .rekal file, and the status counts it as saved.
  const downloading = page.waitForEvent('download');
  await local
    .getByRole('button', { name: /^Download the backup of / })
    .first()
    .click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^rekal-backup-.*\.rekal$/);
  await expect(page.getByRole('region', { name: 'Status' })).toContainText('Last backup file saved:');

  // Restore after confirmation.
  await local
    .getByRole('button', { name: /^Restore the backup of / })
    .first()
    .click();
  const confirm = page.getByRole('dialog', { name: 'Restore backup' });
  await expect(confirm).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await confirm.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText(/^Backup restored: \d+ notes, \d+ cards\.$/)).toBeVisible({ timeout: 30_000 });

  // Check collection: confirmation, then the report.
  const maintenance = page.getByRole('region', { name: 'Maintenance' });
  await maintenance.getByRole('button', { name: 'Check collection' }).click();
  const check = page.getByRole('dialog', { name: 'Check collection' });
  await expect(check).toContainText('cannot be undone');
  await check.getByRole('button', { name: 'Check' }).click();
  const checkReport = page.getByRole('region', { name: 'Check collection: report' });
  await expect(checkReport).toContainText('No problems were found.', { timeout: 30_000 });

  // Check media: the unused file is listed and deleted after confirmation.
  await maintenance.getByRole('button', { name: 'Check media' }).click();
  const mediaReport = page.getByRole('region', { name: 'Check media: report' });
  await expect(mediaReport).toContainText('1 file is unused');
  await expect(mediaReport).toContainText('unused.png');
  expect(await axe(page)).toEqual([]);
  await mediaReport.getByRole('button', { name: 'Delete unused files' }).click();
  const remove = page.getByRole('dialog', { name: 'Delete unused files' });
  await remove.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('1 file deleted.')).toBeVisible();
  await expect(mediaReport).toContainText('Every referenced file exists, and every file is used.');

  // Reminder: 31 days without a saved file → the banner; saving a file hides it.
  await backdateReminder(page);
  await page.goto('./decks');
  const banner = page.getByRole('region', { name: 'No backup file saved for 30 days' });
  await expect(banner).toBeVisible();
  expect(await axe(page)).toEqual([]);
  const saving = page.waitForEvent('download');
  await banner.getByRole('button', { name: 'Save backup file' }).click();
  expect((await saving).suggestedFilename()).toMatch(/^rekal-backup-.*\.rekal$/);
  await expect(banner).toBeHidden();
  const status = (await page.evaluate(() => window.__recall?.call('backup.status'))) as { reminderDue: boolean };
  expect(status.reminderDue).toBe(false);
});
