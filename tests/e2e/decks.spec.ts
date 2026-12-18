// TC-196 (AC-IU-040-2, AC-IU-040-4; SCR-001, SCR-003, FR-026, §10.4–§10.6): create a deck, rename
// it into a subdeck, refuse a badly spaced name, delete it with typed confirmation; the welcome
// card of an empty collection; axe on both screens in light and dark mode.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function openDecks(page: Page): Promise<void> {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 2, name: 'Decks' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Default' })).toBeVisible();
}

async function axe(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

test('TC-196 the welcome card of an empty collection offers import, restore and create', async ({ page }) => {
  await openDecks(page);
  const welcome = page.getByRole('region', { name: 'Welcome to Recall' });
  await expect(welcome.getByRole('link', { name: 'Import cards (CSV/TSV)' })).toHaveAttribute(
    'href',
    '/learning/import',
  );
  await expect(welcome.getByRole('link', { name: 'Restore a backup' })).toHaveAttribute(
    'href',
    '/learning/import?kind=backup',
  );
  await welcome.getByRole('button', { name: 'Create a deck' }).click();
  await expect(page.getByRole('dialog', { name: 'Create deck' })).toBeVisible();
});

test('TC-196 create, rename into a subdeck, refuse a bad name, delete with typed confirmation', async ({ page }) => {
  await openDecks(page);

  await page.getByRole('button', { name: 'Create deck' }).first().click();
  const create = page.getByRole('dialog', { name: 'Create deck' });
  await create.getByLabel('Deck name').fill('Spanish');
  await create.getByRole('button', { name: 'Save' }).click();
  await expect(create).toBeHidden();
  await expect(page.getByRole('link', { name: 'Spanish' })).toBeVisible();

  await page.getByRole('button', { name: 'Options for Spanish' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  const rename = page.getByRole('dialog', { name: 'Rename deck' });
  await rename.getByLabel('Deck name').fill('Languages:: Spanish');
  await rename.getByRole('button', { name: 'Save' }).click();
  await expect(rename.getByText('Remove the spaces around “::”.')).toBeVisible();
  await rename.getByLabel('Deck name').fill('Languages::Spanish');
  await rename.getByRole('button', { name: 'Save' }).click();
  await expect(rename).toBeHidden();
  await expect(page.getByRole('link', { name: 'Languages' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Spanish' })).toBeVisible();

  // Collapse state survives a reload (FR-028).
  await page.getByRole('button', { name: 'Collapse Languages' }).click();
  await expect(page.getByRole('link', { name: 'Spanish' })).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand Languages' })).toBeVisible();
  await page.getByRole('button', { name: 'Expand Languages' }).click();

  await page.getByRole('button', { name: 'Options for Languages::Spanish' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  const remove = page.getByRole('dialog', { name: 'Delete deck' });
  await expect(remove.getByText('This deletes no cards in 1 deck. It cannot be undone.')).toBeVisible();
  const confirm = remove.getByRole('button', { name: 'Delete' });
  await expect(confirm).toBeDisabled();
  await remove.getByLabel('Type “Spanish” to confirm').fill('Spanish');
  await confirm.click();
  await expect(remove).toBeHidden();
  await expect(page.getByRole('link', { name: 'Spanish' })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Languages' })).toBeVisible();
});

test('TC-196 the deck overview of an empty deck offers to add notes', async ({ page }) => {
  await openDecks(page);
  await page.getByRole('link', { name: 'Default' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Default' })).toBeVisible();
  await expect(page.getByText('No cards — add notes')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Deck options' })).toHaveAttribute('href', '/learning/options/1');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`TC-196 axe: deck list, dialog and overview (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await openDecks(page);
    expect(await axe(page)).toEqual([]);
    await page.getByRole('button', { name: 'Options for Default' }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(page.getByText('This deletes no cards in 0 decks. It cannot be undone.')).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Default' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Default' })).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });
}
