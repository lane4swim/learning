// TC-209: on iPhone and iPad viewports, portrait and landscape, the navigation and the screen
// content stay inside the safe-area insets (FR-129, IOS-09). Browsers report zero insets outside
// a real device, so the test injects inset values by rewriting every env(safe-area-inset-*) in the
// app's style sheets. WebKit is the target engine; Chromium runs it too (Firefox has no mobile
// emulation). The review rating bar does not exist yet (IU-024 adds it to this test). Plan IU-032.
import { devices, expect, test, type Page } from '@playwright/test';

interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const CASES: Array<{ name: string; device: string; insets: Insets }> = [
  { name: 'iPhone portrait', device: 'iPhone 13', insets: { top: 47, right: 0, bottom: 34, left: 0 } },
  { name: 'iPhone landscape', device: 'iPhone 13 landscape', insets: { top: 0, right: 47, bottom: 21, left: 47 } },
  { name: 'iPad portrait', device: 'iPad (gen 7)', insets: { top: 24, right: 0, bottom: 20, left: 0 } },
  { name: 'iPad landscape', device: 'iPad (gen 7) landscape', insets: { top: 24, right: 0, bottom: 20, left: 0 } },
];

/** Replaces env(safe-area-inset-*) in every rule (also inside @media) with the given pixels. */
async function injectInsets(page: Page, insets: Insets): Promise<number> {
  return page.evaluate((values) => {
    let replaced = 0;
    const visit = (rules: CSSRuleList): void => {
      for (const rule of rules) {
        // cssText, not single properties: shorthands with env() have no longhand values in the CSSOM.
        if (rule instanceof CSSStyleRule && rule.style.cssText.includes('safe-area-inset')) {
          rule.style.cssText = rule.style.cssText.replace(
            /env\(\s*safe-area-inset-(top|right|bottom|left)\s*(?:,[^)]*)?\)/g,
            (_m, side: keyof typeof values) => `${String(values[side])}px`,
          );
          replaced += 1;
        }
        if ('cssRules' in rule && rule.cssRules instanceof CSSRuleList) visit(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets) visit(sheet.cssRules);
    return replaced;
  }, insets);
}

async function expectInside(page: Page, selector: string, insets: Insets): Promise<void> {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('no viewport');
  const boxes = await page.locator(selector).evaluateAll((elements) =>
    elements
      .filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')
      .map((e) => {
        const r = e.getBoundingClientRect();
        return { label: e.textContent.trim().slice(0, 30), x: r.x, y: r.y, right: r.right, bottom: r.bottom };
      }),
  );
  expect(boxes.length, selector).toBeGreaterThan(0);
  for (const box of boxes) {
    const where = `${selector} "${box.label}"`;
    expect(box.x, where).toBeGreaterThanOrEqual(insets.left - 0.5);
    expect(box.y, where).toBeGreaterThanOrEqual(insets.top - 0.5);
    expect(box.right, where).toBeLessThanOrEqual(viewport.width - insets.right + 0.5);
    expect(box.bottom, where).toBeLessThanOrEqual(viewport.height - insets.bottom + 0.5);
  }
}

for (const { name, device, insets } of CASES) {
  test.describe(`TC-209 safe areas: ${name}`, () => {
    // defaultBrowserType cannot be set inside a describe; the project chooses the engine.
    const descriptor: Record<string, unknown> = { ...devices[device] };
    delete descriptor.defaultBrowserType;
    test.use(descriptor);
    test.skip(({ browserName }) => browserName === 'firefox', 'Firefox has no mobile emulation');

    test('navigation and content stay inside the insets', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('./');
      await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
      expect(await injectInsets(page, insets)).toBeGreaterThan(0);

      await expectInside(page, '.nav__item', insets);
      await expectInside(page, '.frame__header h1', insets);
      await expectInside(page, '.frame__main h2', insets);

      // The More menu opens inside the insets as well (it scrolls when the screen is short).
      await page.getByRole('button', { name: 'More' }).click();
      await expectInside(page, '#nav-more', insets);
    });
  });
}
