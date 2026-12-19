// TC-230 (AC-IU-046-3; FR-096, FR-097, FR-099, FR-102…FR-104, SCR-005, §10.7, US-008, US-009):
// open browse?q=…, search, sort, select, bulk-tag and edit in the side pane at desktop width (three
// panes) and phone width (list → detail); syntax errors point at their position; axe finds nothing.
import type { Page } from '@playwright/test';
import { captureClosedRoots, count, fieldHost, getNote, noteIds, typeInto } from '../editor/helpers';
import { axe, csv, expect, importNotes, test } from '../study/helpers';

const ANIMALS: ReadonlyArray<readonly [string, string]> = [
  ['Hund', 'dog'],
  ['Katze', 'cat'],
  ['Maus', 'mouse'],
  ['Affe', 'monkey'],
];

async function seed(page: Page): Promise<void> {
  await importNotes(page, 'Animals', csv('Animals', ANIMALS));
  await importNotes(page, 'Other', csv('Other', [['Baum', 'tree']]));
}

const grid = (page: Page) => page.getByRole('grid', { name: 'Results' });
const bodyRows = (page: Page) => grid(page).locator('[role="row"][aria-rowindex]:not([aria-rowindex="1"])');
const sortFieldCells = (page: Page) => bodyRows(page).locator('[role="gridcell"][data-column="sortField"]');

test.beforeEach(async ({ page }) => {
  await captureClosedRoots(page);
});

test('TC-230 desktop: ?q=, search, sort, select, bulk-tag and edit in the side pane', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await seed(page);
  await page.goto('./browse?q=deck:Animals');
  await expect(page.getByRole('heading', { level: 2, name: 'Browse' })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search' })).toHaveValue('deck:Animals');
  await expect(bodyRows(page)).toHaveCount(4);
  await expect(page.getByText('4 cards')).toBeVisible();
  // Three panes: filters, results and the note editor.
  await expect(page.getByRole('navigation', { name: 'Filters' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Note' })).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // Sort by the sort field, ascending then descending.
  await grid(page)
    .getByRole('button', { name: /Sort field/ })
    .click();
  await expect(sortFieldCells(page)).toHaveText(['Affe', 'Hund', 'Katze', 'Maus']);
  await grid(page)
    .getByRole('button', { name: /Sort field/ })
    .click();
  await expect(sortFieldCells(page)).toHaveText(['Maus', 'Katze', 'Hund', 'Affe']);

  // A syntax error names its position; the query stays in the address bar only when valid.
  const search = page.getByRole('searchbox', { name: 'Search' });
  await search.fill('deck:Animals (tag:x');
  await search.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: /character \d+/ })).toBeVisible();
  await expect(search).toHaveAttribute('aria-invalid', 'true');
  await search.fill('deck:Animals');
  await search.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: /character \d+/ })).toHaveCount(0);
  await expect(bodyRows(page)).toHaveCount(4);

  // Select three rows (click, Shift+click) and add a tag to their notes.
  await sortFieldCells(page).nth(0).click();
  await sortFieldCells(page)
    .nth(2)
    .click({ modifiers: ['Shift'] });
  await expect(page.getByText('3 selected')).toBeVisible();
  await page.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menuitem', { name: 'Add tags…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add tags' });
  await dialog.getByLabel('Tags').fill('zoo');
  await dialog.getByRole('button', { name: 'Add tags' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Changed 3 notes.' })).toBeVisible();
  expect(await count(page, 'tag:zoo')).toBe(3);
  expect(await count(page, 'tag:zoo (Maus or Katze or Hund)')).toBe(3);

  // Edit the active note in the side pane.
  await page.keyboard.press('Escape');
  await sortFieldCells(page).nth(3).click();
  const pane = page.getByRole('complementary', { name: 'Note' });
  await expect(fieldHost(page, 'Back')).toBeVisible();
  await typeInto(page, fieldHost(page, 'Back'), 'monkey, ape');
  await pane.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Note saved.')).toBeVisible();
  const [affe] = await noteIds(page, 'Affe');
  expect((await getNote(page, affe ?? 0)).note.fields).toEqual(['Affe', 'monkey, ape']);
  expect(await axe(page)).toEqual([]);
});

test('TC-230 phone: list → detail, and back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await page.goto('./browse?q=deck:Other');
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(page.getByRole('complementary', { name: 'Note' })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Filters' })).toBeHidden();
  expect(await axe(page)).toEqual([]);

  await sortFieldCells(page).first().click();
  await expect(page.getByRole('complementary', { name: 'Note' })).toBeVisible();
  await expect(grid(page)).toBeHidden();
  await expect(fieldHost(page, 'Front')).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Back to results' }).click();
  await expect(grid(page)).toBeVisible();

  // The filters open as a panel; a deck filter searches it.
  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByRole('navigation', { name: 'Filters' }).getByRole('button', { name: 'Animals' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search' })).toHaveValue('deck:"Animals"');
  await expect(bodyRows(page)).toHaveCount(4);
  await expect(page).toHaveURL(/q=deck%3A%22Animals%22/);
});
