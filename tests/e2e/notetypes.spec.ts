// TC-224 (AC-IU-044-1; FR-035…FR-040, FR-067, US-010): create a note type by cloning, add and
// rename a field by keyboard, add a card type, edit the back template and the CSS, see the live
// preview update for a selected note, see a template error inline with Save refused, save a valid
// change and study a generated card; axe finds nothing on both screens.
import type { Page } from '@playwright/test';
import { axe, expect, test } from './study/helpers';

interface Notetype {
  id: number;
  name: string;
  flds: Array<{ name: string }>;
  tmpls: Array<{ name: string; afmt: string }>;
}

const call = (page: Page, method: string, params: unknown): Promise<unknown> =>
  page.evaluate(([m, p]) => window.__recall?.call(m, p), [method, params] as const);

/** The text and styles of the preview card (the card view uses an open shadow root). */
function previewCard(page: Page): Promise<string> {
  return page
    .getByRole('region', { name: 'Preview' })
    .evaluate((region) =>
      [...region.querySelectorAll('*')].map((element) => element.shadowRoot?.innerHTML ?? '').join(''),
    );
}

test('TC-224 clone a note type, edit fields, card types, templates and CSS with a live preview', async ({ page }) => {
  await page.goto('./notetypes');
  await page.waitForFunction(() => window.__recall !== undefined);
  await expect(page.getByRole('heading', { level: 2, name: 'Note types' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Note types' }).getByRole('listitem')).toHaveCount(5);
  expect(await axe(page)).toEqual([]);

  // Clone the stock Basic type; the editor opens for the copy.
  await page.getByRole('button', { name: 'Add note type' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add note type' });
  await dialog.getByLabel('Based on').selectOption({ label: 'Add: Basic' });
  await dialog.getByLabel('Name').fill('Vocabulary');
  await dialog.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /Vocabulary/ })).toBeVisible();
  const id = Number(/notetypes\/(\d+)/.exec(page.url())?.[1]);
  expect(id).toBeGreaterThan(0);

  // Two notes of the new type, then reload so the preview can pick one.
  await call(page, 'notes.add', { notetypeId: id, deckId: 1, fields: ['Hund', 'dog'], tags: ['animals'] });
  await call(page, 'notes.add', { notetypeId: id, deckId: 1, fields: ['Katze', 'cat'], tags: [] });
  await page.reload();
  await page.waitForFunction(() => window.__recall !== undefined);
  await expect(page.getByRole('heading', { level: 2, name: /Vocabulary/ })).toBeVisible();
  await expect.poll(() => previewCard(page)).toContain('Hund');

  // Fields by keyboard: add "Example", rename "Back" to "Meaning".
  await page.getByLabel('New field').focus();
  await page.keyboard.type('Example');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Name of field 3')).toHaveValue('Example');
  await page.getByLabel('Name of field 2').focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Meaning');
  await page.keyboard.press('Enter');

  // A second card type; its back template and the shared CSS update the preview live.
  await page.getByRole('button', { name: 'Add card type' }).click();
  await expect(page.getByLabel('Card type', { exact: true })).toHaveValue('1');
  await page.getByRole('tab', { name: 'Back template' }).click();
  await page.getByLabel('Back template of Card 2').fill('{{FrontSide}}<hr id=answer>{{Meaning}} — {{Tags}}');
  const preview = page.getByRole('region', { name: 'Preview' });
  await preview.getByRole('radio', { name: 'Back' }).check();
  await expect.poll(() => previewCard(page)).toContain('dog — animals');
  await page.getByRole('tab', { name: 'Styling' }).click();
  await page.getByLabel('Styling (shared by all card types)').fill('.card { color: rgb(170, 0, 0); }');
  await expect.poll(() => previewCard(page)).toContain('rgb(170, 0, 0)');
  await preview.getByLabel('Preview note').selectOption({ label: 'Katze' });
  await expect.poll(() => previewCard(page)).toContain('cat —');
  expect(await axe(page)).toEqual([]);

  // A broken template shows inline and Save is refused.
  await page.getByRole('tab', { name: 'Front template' }).click();
  const front = page.getByLabel('Front template of Card 2');
  await front.fill('{{#Meaning}}{{Front}}');
  await expect(page.getByRole('alert').filter({ hasText: 'Front template of Card 2' })).toBeVisible();
  await expect(front).toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: 'Save' }).click();
  let stored = (await call(page, 'notetypes.get', { notetypeId: id })) as Notetype;
  expect(stored.tmpls).toHaveLength(1);

  // A valid change saves and generates the cards.
  await front.fill('{{Meaning}}');
  await expect(page.getByRole('alert').filter({ hasText: 'Front template of Card 2' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Note type saved.')).toBeVisible();
  stored = (await call(page, 'notetypes.get', { notetypeId: id })) as Notetype;
  expect(stored.flds.map((f) => f.name)).toEqual(['Front', 'Meaning', 'Example']);
  expect(stored.tmpls.map((t) => t.name)).toEqual(['Card 1', 'Card 2']);
  expect(stored.tmpls[0]?.afmt).toBe('{{FrontSide}}<hr id=answer>{{Meaning}}');
  const cards = (await call(page, 'search.run', { query: `note:Vocabulary`, mode: 'cards', limit: 0 })) as {
    total: number;
  };
  expect(cards.total).toBe(4);

  // Study a card generated from the new card type.
  await call(page, 'notes.add', { notetypeId: id, deckId: 1, fields: ['Vogel', 'bird', ''], tags: [] });
  await page.goto('./study/1');
  const card = page.getByRole('region', { name: 'Card', exact: true });
  await expect(card).toBeVisible();
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.getByRole('group', { name: 'Rate your answer' })).toBeVisible();
  await expect(card).toContainText(/dog|cat|bird/);
});
