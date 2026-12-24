// TC-239 (FR-064, NFR-PERF-005, NFR-PRIV-001): \( \) and \[ \] render as SVG inside the card's
// shadow root without any request leaving the origin; the MathJax chunk is requested only for a
// card with math, never at start. Plan IU-038.
import { expect, test, type Page } from '@playwright/test';
import { mount, openHarness } from './helpers';

const MATHJAX_CHUNK = /\/assets\/mathjax-[^/]*\.js$/;

function recordRequests(page: Page, origin: string): { foreign: string[]; mathjax: string[] } {
  const seen = { foreign: [] as string[], mathjax: [] as string[] };
  page.on('request', (request) => {
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    if (new URL(url).origin !== origin) seen.foreign.push(url);
    if (MATHJAX_CHUNK.test(new URL(url).pathname)) seen.mathjax.push(url);
  });
  return seen;
}

const MATH_CARD = {
  html: '<p id="inline">Area: \\(\\pi r^2\\)</p><div id="display">\\[\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}\\]</div><code>\\(x\\)</code>',
  css: '',
  bodyClasses: ['card', 'card1'],
  audio: [],
};

test('TC-239 math renders as SVG in the shadow root and stays on the origin', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? 'http://localhost/').origin;
  const seen = recordRequests(page, origin);
  await openHarness(page);
  expect(seen.mathjax, 'no MathJax chunk at start').toEqual([]);

  await mount(page, { html: '<p>No math here</p>', css: '', bodyClasses: ['card'], audio: [] });
  await page.waitForTimeout(300);
  expect(seen.mathjax, 'no MathJax chunk for a card without math').toEqual([]);

  const view = await mount(page, MATH_CARD);
  const inline = view.locator('#inline mjx-container svg');
  const display = view.locator('#display mjx-container[display="true"] svg');
  await expect(inline).toBeVisible();
  await expect(display).toBeVisible();
  expect((await display.boundingBox())?.width ?? 0).toBeGreaterThan(40);
  await expect(view.locator('#inline')).not.toContainText('\\pi');
  // The glyphs are drawn: outlines in the SVG, and no <use> that lost its target.
  expect(await view.locator('#inline mjx-container svg path[d]').count()).toBeGreaterThanOrEqual(3);
  expect(await view.locator('mjx-container svg use').count()).toBe(0);
  const glyphs = await view.locator('#inline mjx-container svg path[d]').first().boundingBox();
  expect(glyphs?.width ?? 0).toBeGreaterThan(2);
  await expect(view.locator('code')).toHaveText('\\(x\\)');
  expect(seen.mathjax.length, 'the MathJax chunk was loaded on demand').toBeGreaterThan(0);
  expect(seen.foreign).toEqual([]);
  expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
});

test('TC-239 math renders on the review screen', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? 'http://localhost/').origin;
  const seen = recordRequests(page, origin);
  await page.goto('./add');
  await page.waitForFunction(() => window.__recall !== undefined);
  await expect(page.getByLabel('Note type')).toHaveText(/Basic/);
  await page.evaluate(async () => {
    const list = (await window.__recall?.call('notetypes.list')) as Array<{ id: number; name: string }>;
    const basic = list.find((n) => n.name === 'Basic');
    await window.__recall?.call('notes.add', {
      notetypeId: basic?.id,
      deckId: 1,
      fields: ['Euler: \\(e^{i\\pi} + 1 = 0\\)', '\\[\\int_0^1 x\\,dx = \\tfrac12\\]'],
      tags: [],
    });
  });
  await page.goto('./study/1');
  await expect(page.locator('.cardview-card mjx-container svg').first()).toBeVisible();
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.locator('.cardview-card mjx-container[display="true"] svg')).toBeVisible();
  expect(seen.foreign).toEqual([]);
});

test('TC-239 math renders in the Add screen preview, front and back', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? 'http://localhost/').origin;
  const seen = recordRequests(page, origin);
  await page.goto('./add');
  const host = (name: string) => page.getByRole('group', { name, exact: true }).locator('.field-editor__host');
  await host('Front').click();
  await page.keyboard.type('Euler: \\(e^{i\\pi} + 1 = 0\\)');
  await host('Back').click();
  await page.keyboard.type('\\[\\int_0^1 x\\,dx = \\tfrac12\\]');
  await page.getByRole('button', { name: 'Preview' }).click();
  const card = page.getByRole('region', { name: 'Preview' }).locator('.cardview-card');
  await expect(card.locator('mjx-container svg').first()).toBeVisible();
  expect(await card.locator('mjx-container svg path[d]').count()).toBeGreaterThanOrEqual(6);
  expect(await card.locator('mjx-container svg use').count()).toBe(0);
  await page.getByRole('radio', { name: 'Back' }).check();
  await expect(card.locator('mjx-container[display="true"] svg')).toBeVisible();
  expect(await card.locator('mjx-container[display="true"] svg path[d]').count()).toBeGreaterThanOrEqual(6);
  expect(seen.foreign).toEqual([]);
});
