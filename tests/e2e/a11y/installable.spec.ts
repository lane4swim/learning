// TC-242 (AC-IU-050-4; FR-111, NFR-PERF-005): the release build is installable. Chromium's own
// installability check (DevTools protocol Page.getInstallabilityErrors, the check behind the
// install prompt) reports no errors once the service worker controls the page. Lighthouse 12 no
// longer has an installability audit, and adding it fails the licence check (see
// docs/perf/release-1.md), so this check stands in for it. The protocol is Chromium's only.
// A persistent profile: Chromium never offers installation in a private (incognito) context.
import { expect, test } from '../study/helpers';

test('TC-242 the app is installable (manifest, icons, service worker, start URL)', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the installability check is part of the Chromium DevTools protocol');
  await page.goto('./');
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === 'activated');
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = (await cdp.send('Page.getInstallabilityErrors')) as {
    installabilityErrors: Array<{ errorId: string }>;
  };
  expect(installabilityErrors.map((e) => e.errorId)).toEqual([]);
  const manifest = (await cdp.send('Page.getAppManifest')) as { errors: unknown[]; url: string };
  expect(manifest.errors).toEqual([]);
  expect(manifest.url).toMatch(/manifest\.webmanifest$/);
});
