// D-78: the brand header replaces the plain "Rekal" heading: the app mark (option B "Interval",
// D-75) in its fixed brand teal, the wordmark in the text colour, and the interval motif in the
// accent colour from 640 px; compact, in light and dark.
import { expect, test } from '@playwright/test';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`D-78 brand header (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto('./');
    const heading = page.getByRole('heading', { level: 1, name: 'Rekal' });
    await expect(heading).toBeVisible();
    const header = page.locator('header.brand');
    const mark = header.locator('svg.brand__mark');
    await expect(mark).toBeVisible();
    const box = await mark.boundingBox();
    expect(box?.width).toBe(32);
    expect(box?.height).toBe(32);
    // The tile keeps the brand teal in both themes, like the Home Screen icon.
    await expect(mark.locator('.brand__tile-top')).toHaveAttribute('stop-color', '#0f6b63');
    const accent = colorScheme === 'light' ? 'rgb(15, 107, 99)' : 'rgb(127, 211, 196)';
    await expect(header.locator('svg.brand__motif')).toBeVisible();
    await expect(header.locator('svg.brand__motif circle').last()).toHaveCSS('fill', accent);
    const text = colorScheme === 'light' ? 'rgb(27, 31, 36)' : 'rgb(229, 231, 235)';
    await expect(heading.locator('.brand__name')).toHaveCSS('color', text);
    expect((await header.boundingBox())?.height ?? 99).toBeLessThanOrEqual(56);
  });
}

test('D-78 on a phone the motif is hidden and the header stays compact', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  const header = page.locator('header.brand');
  await expect(header.locator('svg.brand__mark')).toBeVisible();
  await expect(header.locator('svg.brand__motif')).toBeHidden();
  expect((await header.boundingBox())?.height ?? 99).toBeLessThanOrEqual(56);
});
