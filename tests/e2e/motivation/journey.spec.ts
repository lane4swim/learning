// TC-256 (US-018, FR-138…FR-140, FR-144; plan IU-054): study a deck to the end; the goal line and
// the header dots fill, the summary shows the session, the streak counts; Settings pauses the
// streak and switches everything off. axe clean; no animation with reduced motion.
import { axe, csv, expect, importNotes, studyFromDecks, test } from '../study/helpers';

const DECK = 'Goal deck';

test('TC-256 daily goal, streak, session summary and the switch', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await importNotes(
    page,
    DECK,
    csv(DECK, [
      ['one', '1'],
      ['two', '2'],
      ['three', '3'],
    ]),
  );

  // Before studying: three new cards to go.
  await page.getByRole('link', { name: 'Decks' }).first().click();
  const goal = page.getByRole('region', { name: "Today's goal" });
  await expect(goal).toContainText('0 of 3 done today');
  await expect(page.locator('.brand__motif [data-share]')).toHaveCount(3);

  await studyFromDecks(page, DECK);
  for (let i = 0; i < 3; i += 1) {
    await page.getByRole('button', { name: 'Show answer' }).click();
    await page.getByRole('group', { name: 'Rate your answer' }).getByRole('button', { name: /^Easy/ }).click();
  }
  const summary = page.getByRole('region', { name: 'This session' });
  await expect(summary).toContainText('3 cards in under a minute');
  await expect(summary).toContainText(/Memory strengthened: \+\d+ days/);
  expect(await axe(page)).toEqual([]);

  // Back on the deck list: done for today, a one-day streak, all dots full.
  await page.getByRole('link', { name: 'Decks' }).first().click();
  await expect(goal).toContainText('Done for today.');
  await expect(goal).toContainText('1 day in a row');
  const shares = page.locator('.brand__motif [data-share]');
  await expect(shares).toHaveCount(3);
  expect(await shares.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-share')))).toEqual(['1', '1', '1']);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(await axe(page)).toEqual([]);

  // Settings: pause and resume the streak.
  await page.goto('./settings');
  await page.getByRole('button', { name: 'Pause streak' }).click();
  await expect(page.getByRole('button', { name: 'Resume streak' })).toBeVisible();
  await page.getByRole('link', { name: 'Decks' }).first().click();
  await expect(goal).toContainText('1 day in a row');
  await page.goto('./settings');
  await page.getByRole('button', { name: 'Resume streak' }).click();
  await expect(page.getByRole('button', { name: 'Pause streak' })).toBeVisible();

  // The switch: off hides every motivation element; on brings them back.
  await page.getByRole('checkbox', { name: 'Show the daily goal, streak and achievements' }).uncheck();
  await page.getByRole('link', { name: 'Decks' }).first().click();
  await expect(page.getByRole('link', { name: DECK, exact: true })).toBeVisible();
  await expect(goal).toHaveCount(0);
  await expect(page.locator('.brand__motif [data-share]')).toHaveCount(0);
  await page.goto('./settings');
  await page.getByRole('checkbox', { name: 'Show the daily goal, streak and achievements' }).check();
  await page.getByRole('link', { name: 'Decks' }).first().click();
  await expect(goal).toContainText('Done for today.');
});
