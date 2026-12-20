// Shared steps of the TC-241 journeys (plan IU-050): a persistent profile that accepts downloads,
// with the save picker and share sheet removed so that every engine takes the <a download> path.
import { readFile } from 'node:fs/promises';
import type { Download, Page } from '@playwright/test';
import { expect, test } from '../study/helpers';

export { expect, test };

export async function plainDownloads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const target = window as unknown as Record<string, unknown>;
    delete target.showSaveFilePicker;
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
}

/** Clicks `trigger` and returns the download's name and bytes. */
export async function download(page: Page, trigger: () => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  const downloading = page.waitForEvent('download');
  await trigger();
  const file: Download = await downloading;
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

/** Cards a search finds, read through the test hook (the journeys act only through the screens). */
export async function count(page: Page, query: string): Promise<number> {
  const result = (await page.evaluate((q) => window.__recall?.call('search.run', { query: q, limit: 0 }), query)) as {
    total: number;
  };
  return result.total;
}

export async function openApp(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);
}

/** Follows a link of the main navigation, opening its More menu when the link is in there. */
export async function navigate(page: Page, label: string): Promise<void> {
  const nav = page.getByRole('navigation', { name: /^(Main navigation|Hauptnavigation)$/ });
  const link = nav.getByRole('link', { name: label, exact: true });
  if (!(await link.isVisible())) await nav.getByRole('button', { name: /^(More|Mehr)$/ }).click();
  await link.click();
}
