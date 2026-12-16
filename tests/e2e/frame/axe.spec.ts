// TC-124: axe-core finds no WCAG 2.2 AA violations on the app frame in light and dark mode.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const colorScheme of ['light', 'dark'] as const) {
  for (const width of [320, 1280]) {
    test(`TC-124 no WCAG 2.2 AA violations (${colorScheme}, ${String(width)} px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto('./');
      await expect(page.getByRole('heading', { level: 2, name: 'Decks' })).toBeVisible();
      await page.getByRole('button', { name: 'More' }).click();
      await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();

      const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual(
        [],
      );
    });
  }
}
