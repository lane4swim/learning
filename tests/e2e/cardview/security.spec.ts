// TC-090 (FR-063, BR-054, SEC-001, NFR-SEC-001): DS-05 cards with script, on* handlers,
// javascript: links, SVG script, iframes and meta refresh. Nothing executes or navigates, no
// request leaves the origin, the indicator shows, and the stored data stay unchanged. Plan IU-031.
import { expect, test, type Page } from '@playwright/test';
import { cardHost, maliciousCards, mount, openHarness } from './helpers';

const INTERACTIVE = ['#js1', '#js2', '#js3', '#js4', '#js5', '#svglink', '#svgset', '#hover', 'summary'];

async function storedCounts(page: Page): Promise<unknown> {
  return page.evaluate(async () => {
    const result = (await window.__recall?.call('collection.open')) as { stats: unknown };
    return result.stats;
  });
}

for (const card of maliciousCards()) {
  test(`TC-090 ${card.name}: ${card.description}`, async ({ page, baseURL }) => {
    const pwnedLogs: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('PWNED')) pwnedLogs.push(message.text());
    });
    let dialogs = 0;
    page.on('dialog', (dialog) => {
      dialogs += 1;
      void dialog.dismiss();
    });
    const origin = new URL(baseURL ?? 'http://localhost/').origin;
    const foreign: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:')) foreign.push(url);
    });

    await openHarness(page);
    const before = await storedCounts(page);
    const url = page.url();
    const rendered = { html: card.html, css: card.css, bodyClasses: ['card', 'card1'], audio: [] };
    await mount(page, rendered);
    const atMount = (await page.evaluate(() => window.__cspViolations)) ?? [];

    if (card.name === 'css-tracker-overlay') {
      await expect(page.getByRole('note')).toHaveCount(0);
      await expect(cardHost(page).locator('[data-recall-remote]')).toHaveCount(1);
    } else {
      await expect(page.getByRole('note')).toHaveText('Scripts in this card are disabled.');
    }

    for (const selector of INTERACTIVE) {
      const target = cardHost(page).locator(selector);
      if ((await target.count()) === 0) continue;
      await target.first().hover({ force: true });
      await target.first().click({ force: true });
    }
    await page.waitForTimeout(500);

    expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
    expect(pwnedLogs).toEqual([]);
    expect(dialogs).toBe(0);
    expect(page.url()).toBe(url);
    expect(foreign).toEqual([]);
    // CSP reports show no executed script. Chromium reports every on* attribute and <base> it parses,
    // even in the sanitiser's inert document, so reports may appear while the card is built; each one
    // is an enforced block, and nothing is reported once the card is shown and used.
    for (const report of atMount) expect(report).toMatch(/^enforce (script-src(-attr|-elem)? inline|base-uri \S*)$/);
    expect(await page.evaluate(() => window.__cspViolations)).toEqual(atMount);
    // The card shown is unchanged, and nothing was written.
    expect(JSON.parse((await page.evaluate(() => window.__recallCardView?.mountedCard())) ?? 'null')).toEqual(rendered);
    expect(await storedCounts(page)).toEqual(before);
    // No card content lands in the light DOM.
    expect(await page.locator('#e2e-cardview script, #e2e-cardview iframe').count()).toBe(0);
    expect(await cardHost(page).locator('script, iframe, object, embed, meta, base, link, form').count()).toBe(0);
  });
}
