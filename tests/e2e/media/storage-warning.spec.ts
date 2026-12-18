// Media storage warning (FR-052, IOS-01). Playwright's WebKit runs in an ephemeral context that,
// like Safari Private Browsing, refuses Blobs in IndexedDB; Chromium and Firefox store them.
import { expect, test } from '@playwright/test';

test('the media storage warning shows only where Blobs cannot be stored', async ({ page, browserName }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 2, name: 'Decks' })).toBeVisible();
  const warning = page.getByRole('heading', { name: 'Images and audio cannot be saved' });
  if (browserName === 'webkit') {
    await expect(warning).toBeVisible();
    await page.getByRole('button', { name: 'Dismiss' }).click();
    await expect(warning).toBeHidden();
  } else {
    // Give the check time to answer before asserting that nothing appeared.
    await page.waitForTimeout(500);
    await expect(warning).toBeHidden();
  }
});
