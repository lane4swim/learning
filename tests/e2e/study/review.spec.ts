// TC-213 (AC-IU-022-6; §10.3, NFR-A11Y-002): the rating buttons form a labelled group whose
// buttons carry their intervals, the focus moves to Good after the reveal, the card is a region
// labelled "Card", and axe finds nothing on the review and congratulations screens.
// TC-005 (AC-IU-022-4; FR-003): an answer confirmed on screen survives killing the page at once.
import { answeredToday, axe, csv, expect, importNotes, test } from './helpers';

test('TC-213 the rating group is labelled, carries intervals and focuses Good; axe is clean', async ({ page }) => {
  const id = await importNotes(page, 'Axe', csv('Axe', [['eins', 'one']]));
  await page.goto(`./study/${String(id)}`);
  await expect(page.getByRole('region', { name: 'Card', exact: true })).toContainText('eins');
  await expect(page.getByRole('status', { name: 'Cards left' })).toHaveText('100');
  expect(await axe(page)).toEqual([]);

  await page.keyboard.press('Space');
  const group = page.getByRole('group', { name: 'Rate your answer' });
  await expect(group).toBeVisible();
  await expect(page.getByRole('region', { name: 'Card', exact: true })).toContainText('one');
  const names = await group.getByRole('button').evaluateAll((buttons) => buttons.map((b) => b.textContent));
  expect(names).toHaveLength(4);
  for (const [index, label] of ['Again', 'Hard', 'Good', 'Easy'].entries()) {
    expect(names[index]).toMatch(new RegExp(`^${label}\\S+`));
  }
  await expect(group.getByRole('button', { name: /^Good/ })).toBeFocused();
  for (const button of await group.getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  expect(await axe(page)).toEqual([]);

  await page.keyboard.press('4');
  await expect(page.getByRole('heading', { name: 'Congratulations!' })).toBeVisible();
  await expect(page.getByText(/More cards are due (tomorrow|in \d+ days)\./)).toBeVisible();
  expect(await axe(page)).toEqual([]);
});

test('TC-005 an answer shown as saved survives killing the page right after it', async ({ context, page }) => {
  const id = await importNotes(
    page,
    'Kill',
    csv('Kill', [
      ['a', 'A'],
      ['b', 'B'],
      ['c', 'C'],
    ]),
  );
  await page.goto(`./study/${String(id)}`);
  const card = page.getByRole('region', { name: 'Card', exact: true });
  await expect(card).toBeVisible();
  const first = await card.textContent();
  await page.keyboard.press('Space');
  await expect(page.getByRole('group', { name: 'Rate your answer' })).toBeVisible();
  await page.keyboard.press('3');
  // The next front is the confirmation (FR-003); the page dies within 100 ms of it.
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
  await expect(card).not.toHaveText(first ?? '');
  // WebKit closes a persistent context with its last page, so a blank tab keeps the profile open;
  // the app loads in it only after the killed page is gone.
  const next = await context.newPage();
  await page.evaluate(() => {
    window.__recall?.terminate();
  });
  await page.close({ runBeforeUnload: false });

  await next.goto('./');
  await next.waitForFunction(() => window.__recall !== undefined);
  expect(await answeredToday(next, 'Kill')).toBe(1);
});
