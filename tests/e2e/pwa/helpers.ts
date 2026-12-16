import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

/** The build the Playwright webServer made (`npm run build -- --mode e2e`). */
export const DIST = join(process.cwd(), 'dist');

/** A private copy of the build, so a test can "deploy" a second version without touching dist. */
export function copyDist(): { dir: string; remove(): void } {
  const dir = mkdtempSync(join(tmpdir(), 'recall-site-'));
  cpSync(DIST, dir, { recursive: true });
  return {
    dir,
    remove: () => {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Waits until the page is controlled by the service worker (first install claims the page). */
export async function waitForController(page: Page): Promise<void> {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 15_000 });
}

/** Waits until the service worker reports its precache complete. */
export async function waitForOfflineReady(page: Page): Promise<void> {
  await page.waitForFunction(
    async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return reg?.active?.state === 'activated';
    },
    undefined,
    { timeout: 15_000 },
  );
  await waitForController(page);
}
