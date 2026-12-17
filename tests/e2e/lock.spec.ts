// TC-072 (FR-116, AC-IU-033-3): a second tab offers the takeover; after it, the first tab is
// read-only and refuses writes, and the tab that took over can write. Two pages of one browser
// context share the origin's Web Lock and IndexedDB. Needs the `--mode e2e` build (window.__recall).
import { expect, test, type Page } from '@playwright/test';

interface RecallTestHook {
  call(method: string, params?: unknown): Promise<unknown>;
}

/** Calls e2e.put and returns its result or the error code. */
function tryWrite(page: Page, id: string): Promise<unknown> {
  return page.evaluate(async (key) => {
    const hook = (window as unknown as { __recall?: RecallTestHook }).__recall;
    if (!hook) throw new Error('no test hook');
    try {
      return await hook.call('e2e.put', { id: key, value: key });
    } catch (error) {
      return { code: (error as { code?: string }).code };
    }
  }, id);
}

test('TC-072 second tab, lock takeover', async ({ context }) => {
  const tabA = await context.newPage();
  await tabA.goto('./');
  await expect(tabA.getByRole('navigation').first()).toBeVisible();
  expect(await tryWrite(tabA, 'a-before')).toEqual({ stored: 'a-before' });

  const tabB = await context.newPage();
  await tabB.goto('./');
  await expect(tabB.getByText('Open in another tab — take over?')).toBeVisible();
  await expect(tabB.getByRole('navigation')).toHaveCount(0);

  await tabB.getByRole('button', { name: 'Take over' }).click();
  await expect(tabB.getByRole('navigation').first()).toBeVisible();
  expect(await tryWrite(tabB, 'b-after')).toEqual({ stored: 'b-after' });

  await expect(tabA.getByRole('status').filter({ hasText: 'open in another tab' })).toBeVisible();
  expect(await tryWrite(tabA, 'a-after')).toEqual({ code: 'DB_LOCKED_ELSEWHERE' });
});
