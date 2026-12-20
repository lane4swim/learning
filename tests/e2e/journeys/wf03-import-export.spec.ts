// TC-241 WF-03 (UC-005, UC-006): import a CSV file on the import screen, export the notes as text on
// the export screen, and import that file again: every row matches its note. Plan IU-050.
import { csv, importNotes } from '../study/helpers';
import { count, download, expect, navigate, plainDownloads, test } from './helpers';

test('TC-241 WF-03 import a CSV file, export the notes as text, import it back', async ({ page }) => {
  await plainDownloads(page);
  await importNotes(
    page,
    'Vokabeln',
    csv('Vokabeln', [
      ['Haus', 'house'],
      ['Baum', 'tree'],
    ]),
  );
  expect(await count(page, 'deck:Vokabeln')).toBe(2);

  await navigate(page, 'Export');
  await expect(page.getByRole('heading', { level: 2, name: 'Export' })).toBeVisible();
  await page.getByRole('radio', { name: /Notes as text/ }).check();
  const file = await download(page, () => page.getByRole('button', { name: 'Export' }).click());
  expect(file.name).toMatch(/^recall-notes-\d{4}-\d{2}-\d{2}\.txt$/);
  const text = file.bytes.toString('utf8');
  expect(text).toContain('#separator:tab');
  expect(text).toContain('Haus');

  await navigate(page, 'Import');
  await page.getByLabel('Choose a file').setInputFiles({ name: file.name, mimeType: 'text/plain', buffer: file.bytes });
  await page.getByRole('button', { name: /^Import$/ }).click();
  const report = page.getByRole('region', { name: 'Import finished' });
  await expect(report).toBeVisible();
  expect(await count(page, 'deck:Vokabeln')).toBe(2);
});
