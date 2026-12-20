// TC-241 WF-02 (UC-003, UC-004): add a note on the add screen, find it in the browser, change it in
// the editor and study the changed card. Plan IU-050.
import { captureClosedRoots, fieldHost, typeInto } from '../editor/helpers';
import { count, expect, navigate, openApp, test } from './helpers';

test('TC-241 WF-02 add a note, edit it, and study the changed card', async ({ page }) => {
  await captureClosedRoots(page);
  await openApp(page);
  await navigate(page, 'Add');
  await expect(page.getByRole('heading', { level: 2, name: 'Add note' })).toBeVisible();
  await typeInto(page, fieldHost(page, 'Front'), 'Pferd');
  await typeInto(page, fieldHost(page, 'Back'), 'hours');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Note added.')).toBeVisible();
  expect(await count(page, 'Pferd')).toBe(1);

  // Find the note in the browser and correct the typo in the side pane's editor.
  await page.setViewportSize({ width: 1280, height: 860 });
  await navigate(page, 'Browse');
  const search = page.getByRole('searchbox', { name: 'Search' });
  await search.fill('Pferd');
  await search.press('Enter');
  const grid = page.getByRole('grid', { name: 'Results' });
  await grid.locator('[role="gridcell"][data-column="sortField"]').first().click();
  await expect(fieldHost(page, 'Back')).toBeVisible();
  await typeInto(page, fieldHost(page, 'Back'), 'horse');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => count(page, 'back:horse')).toBe(1);

  // Study it: the card shows the edited answer.
  await page.goto('./study/1');
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.getByRole('region', { name: 'Card', exact: true })).toContainText('horse');
});
