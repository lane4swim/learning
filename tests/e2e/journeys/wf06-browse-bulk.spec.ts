// TC-241 WF-06 (UC-009): search in the browser, select every result, add a tag and move the cards
// to another deck in bulk. Plan IU-050.
import { csv, importNotes } from '../study/helpers';
import { count, expect, test } from './helpers';

test('TC-241 WF-06 search, select all, tag and move in bulk', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await importNotes(
    page,
    'Obst',
    csv('Obst', [
      ['Apfel', 'apple'],
      ['Birne', 'pear'],
      ['Kirsche', 'cherry'],
    ]),
  );
  await importNotes(page, 'Ziel', csv('Ziel', [['Ort', 'place']]));

  await page.goto('./browse');
  const search = page.getByRole('searchbox', { name: 'Search' });
  await search.fill('deck:Obst');
  await search.press('Enter');
  await expect(page.getByText('3 cards')).toBeVisible();
  await page.getByRole('button', { name: 'Select all' }).click();

  await page.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menuitem', { name: 'Add tags…' }).click();
  const tags = page.getByRole('dialog', { name: 'Add tags' });
  await tags.getByLabel('Tags').fill('frucht');
  await tags.getByRole('button', { name: 'Add tags' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Changed 3 notes.' })).toBeVisible();
  expect(await count(page, 'tag:frucht')).toBe(3);

  await page.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menuitem', { name: 'Change deck…' }).click();
  const move = page.getByRole('dialog', { name: 'Change deck' });
  await move.getByLabel('Deck').selectOption({ label: 'Ziel' });
  await move.getByRole('button', { name: 'Move' }).click();
  await expect.poll(() => count(page, 'deck:Ziel tag:frucht')).toBe(3);
});
