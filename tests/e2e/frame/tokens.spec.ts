// TC-125: prefers-color-scheme dark applies the dark tokens; prefers-reduced-motion disables transitions.
import { expect, test, type Page } from '@playwright/test';

async function tokens(page: Page): Promise<{ bg: string; text: string; bodyBg: string }> {
  return page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return {
      bg: root.getPropertyValue('--color-bg').trim(),
      text: root.getPropertyValue('--color-text').trim(),
      bodyBg: getComputedStyle(document.body).backgroundColor,
    };
  });
}

test('TC-125 dark tokens apply with prefers-color-scheme: dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  const light = await tokens(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  const dark = await tokens(page);
  expect(light.bg).not.toBe('');
  expect(dark.bg).not.toBe(light.bg);
  expect(dark.text).not.toBe(light.text);
  expect(dark.bodyBg).not.toBe(light.bodyBg);
});

test('TC-125 prefers-reduced-motion disables transitions', async ({ page }) => {
  const duration = () =>
    page.evaluate(() => {
      const link = document.querySelector('nav a');
      return link ? getComputedStyle(link).transitionDuration : 'missing';
    });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  expect((await duration()).split(',').some((d) => parseFloat(d) > 0)).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await duration()).split(',').every((d) => parseFloat(d) === 0)).toBe(true);
});

test('TC-125 the layout respects safe-area insets and inputs are at least 16 px', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  const css = await page.evaluate(() =>
    [...document.styleSheets].flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join('\n'),
  );
  expect(css).toContain('safe-area-inset-bottom');
  expect(css).toContain('safe-area-inset-left');
  const inputSize = await page.evaluate(() => {
    const input = document.createElement('input');
    document.body.append(input);
    const size = parseFloat(getComputedStyle(input).fontSize);
    input.remove();
    return size;
  });
  expect(inputSize).toBeGreaterThanOrEqual(16);
});
