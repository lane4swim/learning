// TC-092 (FR-062, BR-055, ADR-006): card CSS fidelity and containment — body/html/:root
// selectors, .card, night mode, @font-face, a position:fixed overlay that stays in the card area,
// and DS-03 screenshots compared with owner-approved baselines. Plan IU-031.
import { expect, test } from '@playwright/test';
import { mediaDataUrls, renderCorpus, type Ds03Card } from '../../fixtures/ds03/load';
import { cardHost, expectBaseline, maliciousCards, mount, openHarness } from './helpers';

const corpus = renderCorpus();
const media = mediaDataUrls();

function cardOf(prefix: string, side: 'front' | 'back' = 'back'): Ds03Card {
  const found = corpus.find((c) => c.id.startsWith(prefix) && c.id.endsWith(side));
  if (!found) throw new Error(`no DS-03 card ${prefix}`);
  return found;
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openHarness(page);
});

test('TC-092 body, html and :root selectors style the card root; night mode switches', async ({ page }) => {
  const { card } = cardOf('02-');
  await mount(page, card);
  const root = cardHost(page).locator('.recall-root');
  await expect(root).toHaveCSS('background-color', 'rgb(253, 246, 227)');
  await expect(root).toHaveCSS('font-family', 'Georgia, serif');
  await expect(cardHost(page).locator('.term')).toHaveCSS('color', 'rgb(21, 101, 192)');
  // The app around the card keeps its own styles.
  await expect(page.locator('body')).not.toHaveCSS('background-color', 'rgb(253, 246, 227)');

  await mount(page, card, { nightMode: true });
  await expect(root).toHaveCSS('background-color', 'rgb(30, 30, 30)');
  await expect(cardHost(page).locator('.term')).toHaveCSS('color', 'rgb(144, 202, 249)');
});

test('TC-092 .card and .cardN rules apply; cloze styling follows night mode', async ({ page }) => {
  await mount(page, cardOf('03-').card);
  await expect(cardHost(page).locator('.cloze').first()).toHaveCSS('color', 'rgb(0, 0, 255)');
  await expect(cardHost(page).locator('.recall-root')).toHaveCSS('text-align', 'center');
  await mount(page, cardOf('03-').card, { nightMode: true });
  await expect(cardHost(page).locator('.cloze').first()).toHaveCSS('color', 'rgb(173, 216, 230)');
});

test('TC-092 @font-face is hoisted to the document with a prefixed family and a media URL', async ({ page }) => {
  const appFont = await page
    .locator('nav')
    .first()
    .evaluate((el) => getComputedStyle(el).fontFamily);
  await mount(page, cardOf('06-').card);
  const hoisted = await page
    .locator('style[data-recall-card-fonts]')
    .evaluateAll((els) => els.map((e) => e.textContent).join(''));
  expect(hoisted).toMatch(
    /@font-face \{ font-family: "rc\d+-Handwriting"; src: url\("\/learning\/media\/handwriting\.woff2"\) format\('woff2'\);? \}/,
  );
  await expect(cardHost(page).locator('.recall-root')).toHaveCSS('font-family', /"?rc\d+-Handwriting"?, cursive/);
  expect(
    await page
      .locator('nav')
      .first()
      .evaluate((el) => getComputedStyle(el).fontFamily),
  ).toBe(appFont);
});

for (const overlay of ['07-fixed-overlay', 'css-tracker-overlay']) {
  test(`TC-092 a position:fixed overlay stays inside the card area (${overlay})`, async ({ page }) => {
    const malicious = maliciousCards().find((c) => c.name === overlay);
    const card = malicious
      ? { html: malicious.html, css: malicious.css, bodyClasses: ['card', 'card1'], audio: [] }
      : cardOf('07-', 'front').card;
    await mount(page, card);
    const host = cardHost(page);
    await expect(host).toHaveCSS('contain', /paint/);
    const hostBox = await host.boundingBox();
    const overlayBox = await host.locator('.overlay').boundingBox();
    expect(hostBox && overlayBox).toBeTruthy();
    if (!hostBox || !overlayBox) return;
    // Painted only inside the host: the visible part of the overlay is clipped to the host.
    const visible = await host.locator('.overlay').evaluate((el) => {
      const r = el.getBoundingClientRect();
      const h = (el.getRootNode() as ShadowRoot).host.getBoundingClientRect();
      return {
        left: Math.max(r.left, h.left),
        top: Math.max(r.top, h.top),
        right: Math.min(r.right, h.right),
        bottom: Math.min(r.bottom, h.bottom),
      };
    });
    expect(visible.right - visible.left).toBeLessThanOrEqual(hostBox.width + 1);
    // The app UI outside the card is not covered: hit-testing the navigation finds the navigation.
    const nav = page.getByRole('navigation').first();
    const navBox = await nav.boundingBox();
    if (!navBox) throw new Error('navigation not visible');
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('nav') !== null, {
      x: navBox.x + navBox.width / 2,
      y: navBox.y + navBox.height / 2,
    });
    expect(hit).toBe(true);
    // Card CSS cannot restyle the host from inside (:host rules are rewritten).
    await expect(host).not.toHaveCSS('position', 'fixed');
  });
}

test.describe('TC-092 DS-03 screenshots against approved baselines', () => {
  // Owner decision (spec D-41): screenshots are compared in Chromium only. Firefox and WebKit run
  // every other TC-092 check above (selectors, night mode, @font-face, overlay containment).
  test.skip(({ browserName }) => browserName !== 'chromium', 'DS-03 screenshots are compared in Chromium only (D-41)');
  const firstCards = new Map<string, Ds03Card[]>();
  for (const card of corpus) {
    const key = card.id.split('/')[0] ?? card.id;
    if (!card.id.includes('/n0/c0/')) continue;
    firstCards.set(key, [...(firstCards.get(key) ?? []), card]);
  }
  for (const [slug, cards] of firstCards) {
    test(`DS-03 ${slug}`, async ({ page }, testInfo) => {
      for (const { id, card } of cards) {
        const modes = id.endsWith('back') ? [false, true] : [false];
        for (const nightMode of modes) {
          await mount(page, card, { nightMode, mediaUrls: media });
          await page.evaluate(() => document.fonts.ready);
          const name = `${id.replaceAll('/', '-')}${nightMode ? '-night' : ''}.png`;
          await expectBaseline(page.locator('#e2e-cardview .cardview'), name, testInfo);
        }
      }
    });
  }
});
