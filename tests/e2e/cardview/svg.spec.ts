// TC-095 (BR-056): inline SVG with a CSS stroke animation renders and animates; script,
// foreignObject, SMIL and external href are removed. Plan IU-031.
import { expect, test } from '@playwright/test';
import { renderCorpus } from '../../fixtures/ds03/load';
import { cardHost, mount, openHarness } from './helpers';

test('TC-095 stroke animation plays; forbidden SVG content is gone', async ({ page }) => {
  const entry = renderCorpus().find((c) => c.id.startsWith('10-') && c.id.endsWith('back'));
  if (!entry) throw new Error('no SVG card in DS-03');
  await openHarness(page);
  await mount(page, entry.card);

  const host = cardHost(page);
  const svg = host.locator('svg.kanji');
  await expect(svg).toBeVisible();
  await expect(svg.locator('path')).toHaveCount(3);

  const offset = (n: number) =>
    svg.locator(`path.s${String(n)}`).evaluate((el) => Number.parseFloat(getComputedStyle(el).strokeDashoffset));
  // The first stroke starts fully hidden (offset 120) and draws to 0; the later strokes wait.
  await expect.poll(() => offset(1), { timeout: 5000 }).toBeLessThan(120);
  expect(await offset(3)).toBe(120);
  await expect.poll(() => offset(3), { timeout: 10_000 }).toBe(0);
  const animation = await svg.locator('path.s2').evaluate((el) => getComputedStyle(el).animationName);
  expect(animation).toBe('draw');

  for (const forbidden of ['script', 'foreignObject', 'animate', 'set', 'animateMotion', 'animateTransform']) {
    expect(await svg.locator(forbidden).count(), forbidden).toBe(0);
  }
  const hrefs = await svg.locator('use').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  expect(hrefs.every((h) => h === null || h.startsWith('#'))).toBe(true);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
  await expect(page.getByRole('note')).toHaveText('Scripts in this card are disabled.');
});
