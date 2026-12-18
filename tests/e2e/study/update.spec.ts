// TC-071 (AC-IU-022-5; FR-113, WF-06): an update that arrives during a review shows the banner,
// and the reload the user asks for waits until the session ends. The second "deploy" changes sw.js
// in a private copy of the build, as in tests/e2e/pwa/update.spec.ts.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { copyDist, waitForOfflineReady } from '../pwa/helpers';
import { startPagesServer } from '../pwa/pages-server';
import { csv, expect, importNotes, test } from './helpers';

declare global {
  interface Window {
    __recallPwa?: { events: string[]; checkForUpdate(): Promise<void>; applyUpdate(): Promise<void> };
    __marker?: string;
  }
}

test('TC-071 an update during a review waits for the end of the session', async ({ page }) => {
  const copy = copyDist();
  const site = await startPagesServer(copy.dir);
  try {
    const id = await importNotes(
      page,
      'Update',
      csv('Update', [
        ['eins', 'one'],
        ['zwei', 'two'],
      ]),
      site.url,
    );
    await waitForOfflineReady(page);
    await page.goto(`${site.url}study/${String(id)}`);
    await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
    await page.evaluate(() => {
      window.__marker = 'reviewing';
    });

    appendFileSync(join(copy.dir, 'sw.js'), '\n// second build\n');
    await page.evaluate(() => window.__recallPwa?.checkForUpdate());
    const banner = page.getByRole('status').filter({ hasText: 'update' });
    await banner.getByRole('button', { name: 'Reload' }).click({ timeout: 15_000 });
    await expect(page.getByText('The app reloads when your review ends.')).toBeVisible();

    // The reload is held back while the session runs.
    await page.keyboard.press('Space');
    await page.getByRole('group', { name: 'Rate your answer' }).waitFor();
    await page.keyboard.press('4');
    await expect(page.getByRole('region', { name: 'Card', exact: true })).toContainText('zwei');
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.__marker)).toBe('reviewing');

    // The last answer ends the session; the deferred reload follows.
    const navigated = page.waitForEvent('framenavigated');
    await page.keyboard.press('Space');
    await page.getByRole('group', { name: 'Rate your answer' }).waitFor();
    await page.keyboard.press('4');
    await navigated;
    await page.waitForFunction(() => window.__recall !== undefined);
    expect(await page.evaluate(() => window.__marker)).toBeUndefined();
  } finally {
    await site.close();
    copy.remove();
  }
});
