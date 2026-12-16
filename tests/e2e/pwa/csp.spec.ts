// TC-118: an injected inline script and inline event handler do not run and raise securitypolicyviolation.
import { expect, test } from '@playwright/test';
import { DIST } from './helpers';
import { startPagesServer, type PagesServer } from './pages-server';

declare global {
  interface Window {
    __violations?: string[];
    __inlineRan?: boolean;
    __handlerRan?: boolean;
  }
}

let site: PagesServer;
test.beforeAll(async () => {
  site = await startPagesServer(DIST);
});
test.afterAll(async () => {
  await site.close();
});

test('TC-118 inline script and inline handler are blocked by the CSP', async ({ page }) => {
  await page.goto(site.url);
  await expect(page.locator('#root')).not.toBeEmpty();

  const result = await page.evaluate(async () => {
    window.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__violations?.push(e.effectiveDirective || e.violatedDirective);
    });
    const script = document.createElement('script');
    script.textContent = 'window.__inlineRan = true;';
    document.head.append(script);

    const button = document.createElement('button');
    button.setAttribute('onclick', 'window.__handlerRan = true;');
    document.body.append(button);
    button.click();

    await new Promise((r) => setTimeout(r, 300));
    return { inline: window.__inlineRan, handler: window.__handlerRan, violations: window.__violations };
  });

  expect(result.inline).toBeUndefined();
  expect(result.handler).toBeUndefined();
  expect(result.violations.length).toBeGreaterThanOrEqual(2);
  expect(result.violations.every((d) => d.startsWith('script-src'))).toBe(true);
});
