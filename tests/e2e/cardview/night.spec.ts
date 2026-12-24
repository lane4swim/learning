// D-77 (FR-062, FR-120): in dark mode every card view gets the night-mode classes, and a card whose
// CSS has no night-mode rules (the stock note types, §8.7) shows the app's text colour on the page
// background instead of a white strip; a deck's own night-mode CSS still wins (TC-092).
import { expect, test, type Page } from '@playwright/test';
import { cardHost, mount, openHarness } from './helpers';

test.use({ colorScheme: 'dark' });

/** The stock Basic CSS of §8.7 (src/domain/model/stock.ts). */
const STOCK_CSS =
  '.card { font-family: arial; font-size: 20px; text-align: center; color: black; background-color: white; }';
const DARK_TEXT = 'rgb(229, 231, 235)';
const TRANSPARENT = 'rgba(0, 0, 0, 0)';

const rootOf = (page: Page, scope: string) => page.locator(scope).locator('.recall-root').first();

test('D-77 a stock card in night mode takes the app colours; in light mode it stays as authored', async ({ page }) => {
  await openHarness(page);
  const card = { html: '<p>Hund</p>', css: STOCK_CSS, bodyClasses: ['card', 'card1'], audio: [] };
  await mount(page, card, { nightMode: true });
  const root = cardHost(page).locator('.recall-root');
  await expect(root).toHaveCSS('background-color', TRANSPARENT);
  await expect(root).toHaveCSS('color', DARK_TEXT);
  await mount(page, card);
  await expect(root).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(root).toHaveCSS('color', 'rgb(0, 0, 0)');
});

test('D-77 the Add screen preview follows dark mode', async ({ page }) => {
  await page.goto('./add');
  await page.getByRole('group', { name: 'Front', exact: true }).locator('.field-editor__host').click();
  await page.keyboard.type('Hund');
  await page.getByRole('button', { name: 'Preview' }).click();
  const root = rootOf(page, '.note-preview');
  await expect(root).toHaveClass(/\bnightMode\b/);
  await expect(root).toHaveCSS('background-color', TRANSPARENT);
  await expect(root).toHaveCSS('color', DARK_TEXT);
});

test('D-77 the note type preview follows dark mode', async ({ page }) => {
  await page.goto('./notetypes');
  await page
    .getByRole('list', { name: 'Note types' })
    .getByRole('link', { name: /^Basic$/ })
    .click();
  const root = rootOf(page, '.notetypes__card');
  await expect(root).toHaveClass(/\bnightMode\b/);
  await expect(root).toHaveCSS('color', DARK_TEXT);
});

test('D-77 the review screen shows a stock cloze card legibly in dark mode', async ({ page }) => {
  await page.goto('./add');
  await page.getByLabel('Note type').selectOption({ label: 'Cloze' });
  await page.getByRole('group', { name: 'Text', exact: true }).locator('.field-editor__host').click();
  await page.keyboard.type('Paris is the capital of ');
  await page.keyboard.press('ControlOrMeta+Shift+C');
  await page.keyboard.type('France');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Note added.')).toBeVisible();
  await page.goto('./study/1');
  await page.getByRole('button', { name: 'Show answer' }).click();
  const root = rootOf(page, '.cardview-card');
  await expect(root).toHaveCSS('background-color', TRANSPARENT);
  await expect(root).toHaveCSS('color', DARK_TEXT);
  await expect(root.locator('.cloze')).toHaveCSS('color', 'rgb(173, 216, 230)');
});
