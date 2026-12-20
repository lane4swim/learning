// TC-241 WF-07 (UC-010, UC-012): choose German and the dark theme on the settings screen, study a
// card, and read today's figures on the statistics screen, in German. Plan IU-050.
import { csv, importNotes, studyFromDecks } from '../study/helpers';
import { expect, navigate, test } from './helpers';

test('TC-241 WF-07 settings change language and theme; the statistics show the review', async ({ page }) => {
  await importNotes(page, 'Stat', csv('Stat', [['eins', 'one']]));
  await studyFromDecks(page, 'Stat');
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('group', { name: 'Rate your answer' }).getByRole('button', { name: /^Good/ }).click();

  await navigate(page, 'Settings');
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.getByRole('combobox', { name: 'Language' }).selectOption('de');
  await expect(page.getByRole('heading', { level: 2, name: 'Einstellungen' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await navigate(page, 'Statistik');
  await expect(page.getByRole('heading', { level: 2, name: 'Statistik' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Heute' })).toContainText(/1 Karte in \d+ Minuten? gelernt\./);
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
});
