// TC-207 (AC-IU-017-3; SCR-012, FR-023, FR-130, FR-132, §8.5): exporting a backup and a TSV file
// in the browser produces downloads named per §8.5 / BR-064 that import back. The save picker and
// the share sheet are removed before the page loads, so every engine takes the <a download> path
// (the picker and share paths are covered by TC-205). Runs against the `--mode e2e` build:
// window.__recall (declared in tests/e2e/durability.spec.ts) seeds the collection.
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type BrowserContext, type Download, type Page } from '@playwright/test';

// A persistent profile, as an installed app has: WebKit refuses Blobs in IndexedDB in ephemeral
// (private-browsing-like) contexts, which Playwright uses by default, and the seed backup has media.
const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({ playwright, browserName, launchOptions, baseURL }, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'recall-export-profile-'));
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
  }, bytes);
  await page.goto('./export');
  await expect(page.getByRole('heading', { level: 2, name: 'Export' })).toBeVisible();
}

async function exportFile(page: Page): Promise<{ name: string; bytes: number[] }> {
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const download: Download = await downloaded;
  const path = await download.path();
  await expect(page.getByRole('status')).toContainText(download.suggestedFilename());
  return { name: download.suggestedFilename(), bytes: [...(await readFile(path))] };
}

function reimport(page: Page, file: { name: string; bytes: number[] }, kind: 'backup' | 'text'): Promise<unknown> {
  return page.evaluate(
    async ({ file, kind }) => {
      const blob = new File([Uint8Array.from(file.bytes)], file.name);
      const inspected = (await window.__recall?.call('import.inspect', { file: blob })) as { kind: string };
      if (inspected.kind !== kind) throw new Error(`inspected as ${inspected.kind}`);
      return window.__recall?.call('import.run', { kind, file: blob, options: kind === 'text' ? {} : undefined });
    },
    { file, kind },
  );
}

test('TC-207 a backup export downloads a §8.5-named file that restores', async ({ page }) => {
  await seed(page);
  const file = await exportFile(page);
  expect(file.name).toMatch(/^recall-backup-\d{4}-\d{2}-\d{2}-\d{4}\.recall$/);
  const report = (await reimport(page, file, 'backup')) as { counts: unknown };
  expect(report.counts).toEqual({ notes: 3, cards: 4, revlog: 5, media: 2 });
});

test('TC-207 a backup without media and a TSV export import back', async ({ page }) => {
  await seed(page);
  await page.getByRole('checkbox', { name: 'Include media files' }).uncheck();
  const backup = await exportFile(page);
  const restored = (await reimport(page, backup, 'backup')) as { counts: unknown };
  expect(restored.counts).toEqual({ notes: 3, cards: 4, revlog: 5, media: 0 });

  await page.goto('./export');
  await page.getByRole('radio', { name: /Notes as text/ }).check();
  const tsv = await exportFile(page);
  expect(tsv.name).toMatch(/^recall-notes-\d{4}-\d{2}-\d{2}\.txt$/);
  expect(new TextDecoder().decode(Uint8Array.from(tsv.bytes))).toContain('#separator:tab');
  // The notes are still there, so every row matches its note by guid and is skipped (BR-060).
  const report = (await reimport(page, tsv, 'text')) as { counts: { rows: number; added: number; skipped: number } };
  expect(report.counts).toMatchObject({ rows: 3, added: 0, skipped: 3 });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`TC-207 the export screen passes axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await seed(page);
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });
}
