// TC-104: the production build served under /learning/ renders without console errors.
import { expect, test } from '@playwright/test';

test('TC-104 app shell renders under /learning/ without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  const response = await page.goto('./');
  expect(response?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe('/learning/');
  await expect(page.getByRole('heading', { level: 1, name: 'Recall' })).toBeVisible();
  await expect(page.locator('meta[name="build-commit"]')).toHaveAttribute('content', /^[0-9a-f]{7,40}$|^dev$/);
  expect(errors).toEqual([]);
});
