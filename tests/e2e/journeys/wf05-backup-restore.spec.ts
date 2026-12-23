// TC-241 WF-05 (UC-007, UC-008): create a backup on the backups screen and download it, change the
// collection, then restore the downloaded file on the import screen: the change is gone. Plan IU-050.
import { csv, importNotes } from '../study/helpers';
import { count, download, expect, plainDownloads, test } from './helpers';

test('TC-241 WF-05 back up, change the collection, restore the backup file', async ({ page }) => {
  test.setTimeout(120_000);
  await plainDownloads(page);
  await importNotes(page, 'Sicher', csv('Sicher', [['eins', 'one']]));

  await page.goto('./backups');
  await expect(page.getByRole('heading', { level: 2, name: 'Backups' })).toBeVisible();
  const local = page.getByRole('region', { name: 'Local backups' });
  await local.getByRole('button', { name: 'Create backup' }).click();
  await expect(page.getByText('Backup created.')).toBeVisible();
  const file = await download(page, () =>
    local
      .getByRole('button', { name: /^Download the backup of / })
      .first()
      .click(),
  );
  expect(file.name).toMatch(/^rekal-backup-.*\.rekal$/);

  // A change after the backup.
  await importNotes(page, 'Sicher', csv('Sicher', [['zwei', 'two']]));
  expect(await count(page, 'deck:Sicher')).toBe(2);

  await page.goto('./import');
  await page
    .getByLabel('Choose a file')
    .setInputFiles({ name: file.name, mimeType: 'application/zip', buffer: file.bytes });
  await page.getByRole('button', { name: 'Restore this backup' }).click();
  const confirm = page.getByRole('dialog', { name: 'Replace your collection?' });
  await confirm.getByRole('button', { name: 'Replace collection' }).click();
  await expect(page.getByRole('region', { name: 'Restore finished' })).toBeVisible({ timeout: 30_000 });
  expect(await count(page, 'deck:Sicher')).toBe(1);
  expect(await count(page, 'zwei')).toBe(0);
});
