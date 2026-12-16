// TC-114: a write confirmed by the worker RPC survives terminating the worker and a reload.
// Runs against a build made with `--mode e2e`, which exposes window.__recall (never in production).
import { expect, test } from '@playwright/test';

interface RecallTestHook {
  call(method: string, params?: unknown): Promise<unknown>;
  terminate(): void;
}
declare global {
  interface Window {
    __recall?: RecallTestHook;
  }
}

test('TC-114 a confirmed write survives terminating the worker and reloading', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);

  const record = { id: 'tc114', value: `written-${String(Date.now())}` };
  const confirmed = await page.evaluate(async (r) => {
    const hook = window.__recall;
    if (!hook) throw new Error('no test hook');
    const result = await hook.call('e2e.put', r);
    hook.terminate();
    return result;
  }, record);
  expect(confirmed).toEqual({ stored: 'tc114' });

  await page.reload();
  await page.waitForFunction(() => window.__recall !== undefined);
  const read = await page.evaluate(() => window.__recall?.call('e2e.get', { id: 'tc114' }));
  expect(read).toEqual(record);
});
