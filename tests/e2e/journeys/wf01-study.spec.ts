// TC-241 WF-01 (UC-002): open the app, pick a deck, study it to the congratulations screen by tap
// and by keys, and come back to a deck list whose counts reflect the answers. Plan IU-050.
import { csv, importNotes, studyFromDecks } from '../study/helpers';
import { expect, test } from './helpers';

test('TC-241 WF-01 study a deck from the deck list to the congratulations screen', async ({ page }) => {
  await importNotes(
    page,
    'Tiere',
    csv('Tiere', [
      ['Hund', 'dog'],
      ['Katze', 'cat'],
      ['Maus', 'mouse'],
    ]),
  );
  await studyFromDecks(page, 'Tiere');
  const counts = page.getByRole('status', { name: 'Cards left' });
  await expect(counts).toHaveText('300');
  // Tap: reveal, Easy.
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('group', { name: 'Rate your answer' }).getByRole('button', { name: /^Easy/ }).click();
  // Keys: space reveals, 4 rates Easy.
  for (let i = 0; i < 2; i++) {
    await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
    await page.keyboard.press('Space');
    await expect(page.getByRole('group', { name: 'Rate your answer' })).toBeVisible();
    await page.keyboard.press('4');
  }
  await expect(page.getByRole('heading', { name: 'Congratulations!' })).toBeVisible();

  await page.getByRole('link', { name: 'Decks' }).first().click();
  const row = page
    .getByRole('list', { name: 'Decks' })
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: 'Tiere', exact: true }) });
  await expect(row.getByRole('group')).toHaveAccessibleName('0 new, 0 learning, 0 to review');
  await page.reload();
  await expect(row.getByRole('group')).toHaveAccessibleName('0 new, 0 learning, 0 to review');
});
