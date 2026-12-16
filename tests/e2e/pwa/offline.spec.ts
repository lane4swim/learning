// TC-070 (shell part): after the first load, the app shell and a deep link load offline.
// TC-119: no request leaves the origin during the first load and an offline restart.
import { expect, test } from '@playwright/test';
import { DIST, waitForOfflineReady } from './helpers';
import { startPagesServer, type PagesServer } from './pages-server';

let site: PagesServer;
test.beforeAll(async () => {
  site = await startPagesServer(DIST);
});
test.afterAll(async () => {
  await site.close();
});

test('TC-070 shell and deep link /learning/stats load offline after the first visit', async ({ page, context }) => {
  await page.goto(site.url);
  await expect(page.locator('#root')).not.toBeEmpty();
  await waitForOfflineReady(page);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#root')).not.toBeEmpty();

  await page.goto(`${site.url}stats`);
  await expect(page.locator('#root')).not.toBeEmpty();
  expect(await page.evaluate(() => location.pathname)).toBe('/learning/stats');
});

test('TC-070 a first visit to a deep link is served by 404.html and starts the app', async ({ page }) => {
  const response = await page.goto(`${site.url}deck/1`);
  expect(response?.status()).toBe(404);
  await expect(page.locator('#root')).not.toBeEmpty();
});

test('TC-119 no request leaves the origin during the first load and an offline restart', async ({ page, context }) => {
  const origin = new URL(site.url).origin;
  const foreign: string[] = [];
  context.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith('data:') && !url.startsWith('blob:') && new URL(url).origin !== origin) foreign.push(url);
  });

  await page.goto(site.url);
  await waitForOfflineReady(page);
  await context.setOffline(true);
  const restarted = await context.newPage();
  await restarted.goto(site.url);
  await expect(restarted.locator('#root')).not.toBeEmpty();

  expect(foreign).toEqual([]);
});
