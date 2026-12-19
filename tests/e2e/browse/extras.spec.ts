// TC-245 (AC-IU-047-1…3; FR-094, FR-100, FR-101, SCR-016, D-53): the review screen's Card info
// key (browse?q=cid:N&info=1) opens the card info dialog in the Browser; it also opens from the
// selection, with the history, state, memory state and retrievability of a reviewed card; find and
// replace, reset and set due date run from the action menu; axe finds nothing.
import type { Page } from '@playwright/test';
import { axe, csv, expect, importNotes, studyFromDecks, test } from '../study/helpers';

const grid = (page: Page) => page.getByRole('grid', { name: 'Results' });
const bodyRows = (page: Page) => grid(page).locator('[role="row"][aria-rowindex]:not([aria-rowindex="1"])');

async function call<T>(page: Page, method: string, params: unknown): Promise<T> {
  return (await page.evaluate(([m, p]) => window.__recall?.call(m, p), [method, params] as const)) as T;
}

async function search(page: Page, query: string): Promise<void> {
  const box = page.getByRole('searchbox', { name: 'Search' });
  await box.fill(query);
  await box.press('Enter');
}

async function action(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menuitem', { name }).click();
}

test('TC-245 card info from the review screen and the selection; find and replace, reset and set due', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await importNotes(
    page,
    'Info',
    csv('Info', [
      ['Hund', 'dog'],
      ['Katze', 'cat'],
      ['Maus', 'mouse'],
    ]),
  );
  await call(page, 'presets.setFsrs', { enabled: true });

  // Review one card (Easy graduates it), then press I on the next one.
  await studyFromDecks(page, 'Info');
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('group', { name: 'Rate your answer' }).getByRole('button', { name: /^Easy/ }).click();
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
  await page.keyboard.press('i');
  await expect(page).toHaveURL(/\/browse\?q=cid%3A\d+&info=1$|\/browse\?q=cid:\d+&info=1$/);
  const info = page.getByRole('dialog', { name: 'Card info' });
  await expect(info).toBeVisible();
  await expect(info.getByText('No reviews yet.')).toBeVisible();
  await expect(info.getByRole('definition').filter({ hasText: /^New$/ })).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await info.getByRole('button', { name: 'Close' }).click();
  await expect(info).toHaveCount(0);

  // From the selection: the reviewed card shows its history and memory state.
  await search(page, 'deck:Info rated:1');
  await expect(bodyRows(page)).toHaveCount(1);
  await bodyRows(page).first().locator('[role="gridcell"][data-column="sortField"]').click();
  await action(page, 'Card info');
  await expect(info).toBeVisible();
  const history = info.getByRole('table', { name: 'Review history' });
  await expect(history.getByRole('row')).toHaveCount(2);
  await expect(history.getByRole('row').nth(1)).toContainText('Learn');
  await expect(history.getByRole('row').nth(1)).toContainText('Easy');
  await expect(info.getByText('Stability')).toBeVisible();
  await expect(info.getByText('Retrievability')).toBeVisible();
  await expect(info.getByRole('definition').filter({ hasText: /^Review$/ })).toBeVisible();
  await expect(
    info
      .getByRole('definition')
      .filter({ hasText: /^\d+(\.\d+)? days?$/ })
      .first(),
  ).toBeVisible();
  await expect(
    info
      .getByRole('definition')
      .filter({ hasText: /^\d+%$/ })
      .first(),
  ).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await info.getByRole('button', { name: 'Close' }).click();
  const found = await call<{ rows: Array<{ id: number }> }>(page, 'search.run', {
    query: 'deck:Info rated:1',
    limit: 1,
  });
  const reviewed = found.rows[0]?.id ?? 0;

  // Set due date "3!" on the reviewed card.
  await action(page, 'Set due date…');
  const due = page.getByRole('dialog', { name: 'Set due date' });
  await due.getByLabel('Days').fill('3!');
  expect(await axe(page)).toEqual([]);
  await due.getByRole('button', { name: 'Set due date' }).click();
  await expect(page.getByText('Changed 1 card.')).toBeVisible();
  const after = await call<{ card: { ivl: number; due: number }; today: number }>(page, 'card.info', {
    cardId: reviewed,
  });
  expect(after.card.ivl).toBe(3);
  expect(after.card.due).toBe(after.today + 3);

  // Reset the reviewed card: it is new again.
  await action(page, 'Reset…');
  const reset = page.getByRole('dialog', { name: 'Reset cards' });
  await expect(reset.getByRole('checkbox', { name: 'Restore original position where possible' })).toBeChecked();
  await reset.getByRole('checkbox', { name: 'Reset repetition and lapse counts' }).check();
  expect(await axe(page)).toEqual([]);
  await reset.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByText('Changed 1 card.')).toBeVisible();
  const forgotten = await call<{ card: { type: number; reps: number } }>(page, 'card.info', { cardId: reviewed });
  expect(forgotten.card).toMatchObject({ type: 0, reps: 0 });

  // Find and replace in every note of the deck.
  await search(page, 'deck:Info');
  await expect(bodyRows(page)).toHaveCount(3);
  await page.getByRole('button', { name: 'Select all' }).click();
  await action(page, 'Find and replace…');
  const replace = page.getByRole('dialog', { name: 'Find and replace' });
  await replace.getByLabel('Find', { exact: true }).fill('a');
  await replace.getByLabel('Replace with').fill('4');
  await replace.getByLabel('In', { exact: true }).selectOption({ label: 'Front' });
  expect(await axe(page)).toEqual([]);
  await replace.getByRole('button', { name: 'Replace' }).click();
  await expect(page.getByText('Changed 2 cards.')).toBeVisible();
  await expect(grid(page).getByText('K4tze')).toBeVisible();
  await expect(grid(page).getByText('M4us')).toBeVisible();
  await expect(grid(page).getByText('Hund')).toBeVisible();
});
