// TC-214 (AC-IU-022-1, AC-IU-022-6; WF-01, UC-002, US-005): the P1 journey on all three engines:
// import a CSV, study the deck by tap and by keys to the congratulations screen, reload, and the
// counts reflect the answers.
import { answeredToday, csv, expect, importNotes, studyFromDecks, test } from './helpers';

test('TC-214 import a CSV, study to the congratulations screen, reload: the counts reflect it', async ({ page }) => {
  await importNotes(
    page,
    'Journey',
    csv('Journey', [
      ['Hund', 'dog'],
      ['Katze', 'cat'],
      ['Maus', 'mouse'],
    ]),
  );
  await studyFromDecks(page, 'Journey');
  await expect(page.getByText('Journey', { exact: true })).toBeVisible();
  const counts = page.getByRole('status', { name: 'Cards left' });
  await expect(counts).toHaveText('300');

  // First card by tap: "Show answer", then the Easy button.
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('group', { name: 'Rate your answer' }).getByRole('button', { name: /^Easy/ }).click();
  await expect(counts).toHaveText('200');

  // Second card by tapping the card, then a key.
  await page.getByRole('region', { name: 'Card', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Rate your answer' })).toBeVisible();
  await page.keyboard.press('4');
  await expect(counts).toHaveText('100');

  // Third card by keys only.
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Rate your answer' })).toBeVisible();
  await page.keyboard.press('4');

  await expect(page.getByRole('heading', { name: 'Congratulations!' })).toBeVisible();
  await page.reload();
  await page.waitForFunction(() => window.__recall !== undefined);
  await expect(page.getByRole('heading', { name: 'Congratulations!' })).toBeVisible();
  expect(await answeredToday(page, 'Journey')).toBe(3);

  await page.getByRole('link', { name: 'Deck overview' }).click();
  await expect(page.getByText('Nothing is due in this deck today.')).toBeVisible();
  await expect(page.locator('.deck-overview__counts dd')).toHaveText(['0', '0', '0']);
});
