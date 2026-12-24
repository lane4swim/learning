// D-76 (FR-046, FR-067, WCAG 2.4.7): the field editors show their frame, focus ring and
// error state; the open preview button looks pressed; radios and checkboxes use the accent colour.
import { expect, test } from '@playwright/test';
import { fieldHost } from './helpers';

const css = (locator: import('@playwright/test').Locator, property: string): Promise<string> =>
  locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);

test('D-76 field editors have a visible frame, focus ring and error state', async ({ page }) => {
  await page.goto('./add');
  const front = fieldHost(page, 'Front');
  await expect(front).toBeVisible();
  expect(await css(front, 'border-top-width')).toBe('1px');
  expect(await css(front, 'border-top-style')).toBe('solid');
  await front.click();
  expect(await css(front, 'outline-width')).toBe('3px');
  expect(await css(front, 'outline-style')).toBe('solid');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('The first field must not be empty.')).toBeVisible();
  expect(await css(front, 'border-top-width')).toBe('2px');
  expect(await css(front, 'border-top-color')).toBe('rgb(185, 28, 28)');
});

test('D-76 the open preview button looks pressed and the side radios use the accent colour', async ({ page }) => {
  await page.goto('./add');
  const button = page.getByRole('button', { name: 'Preview' });
  await expect(button).toBeVisible();
  const closed = await css(button, 'background-color');
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(await css(button, 'background-color')).toBe('rgb(214, 241, 236)');
  expect(await css(button, 'background-color')).not.toBe(closed);
  const radio = page.getByRole('region', { name: 'Preview' }).getByRole('radio', { name: 'Front' });
  expect(await css(radio, 'accent-color')).toBe('rgb(15, 107, 99)');
});
