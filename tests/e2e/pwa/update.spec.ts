// TC-117: a second deployed build raises update-available; nothing reloads until applyUpdate().
// The second "deploy" changes sw.js in a private copy of the build (any byte change is a new version).
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { copyDist, waitForOfflineReady } from './helpers';
import { startPagesServer } from './pages-server';

interface PwaHook {
  events: string[];
  checkForUpdate(): Promise<void>;
  applyUpdate(): Promise<void>;
}
declare global {
  interface Window {
    __recallPwa?: PwaHook;
    __marker?: string;
  }
}

test('TC-117 update-available without reload; applyUpdate() activates the new worker and reloads', async ({ page }) => {
  const copy = copyDist();
  const site = await startPagesServer(copy.dir);
  try {
    await page.goto(site.url);
    await page.waitForFunction(() => window.__recallPwa !== undefined);
    await waitForOfflineReady(page);
    const firstWorker = readFileSync(join(copy.dir, 'sw.js'), 'utf8');

    appendFileSync(join(copy.dir, 'sw.js'), '\n// second build\n');
    await page.evaluate(() => {
      window.__marker = 'still here';
    });
    await page.evaluate(() => window.__recallPwa?.checkForUpdate());
    await page.waitForFunction(() => window.__recallPwa?.events.includes('update-available'), undefined, {
      timeout: 15_000,
    });

    // FR-113: nothing reloads by itself.
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.__marker)).toBe('still here');

    const navigated = page.waitForEvent('framenavigated');
    await page.evaluate(() => window.__recallPwa?.applyUpdate());
    await navigated;
    await page.waitForFunction(() => window.__recallPwa !== undefined);
    expect(await page.evaluate(() => window.__marker)).toBeUndefined();
    const activeScript = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      const url = reg?.active?.scriptURL ?? '';
      return (await fetch(url, { cache: 'no-store' })).text();
    });
    expect(activeScript).not.toBe(firstWorker);
    expect(activeScript).toContain('// second build');
  } finally {
    await site.close();
    copy.remove();
  }
});
