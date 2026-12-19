// TC-220 (AC-IU-042-4; FR-045, FR-048, FR-067, FR-078, US-003, US-006): add Basic and Cloze notes
// with a duplicate warning, preview front and back, edit a note from the review screen (E) and
// see the card re-render after saving; axe finds nothing on both screens.
// TC-218 (browser part): the browser's own editing commands work in the closed shadow root, and
// the editor's text is at least 16 px (IOS-08).
import { axe, expect, test } from '../study/helpers';
import { captureClosedRoots, count, editorHtml, fieldHost, typeInto } from './helpers';

test.beforeEach(async ({ page }) => {
  await captureClosedRoots(page);
  await page.goto('./add');
  await page.waitForFunction(() => window.__recall !== undefined);
  await expect(page.getByRole('heading', { level: 2, name: 'Add note' })).toBeVisible();
});

test('TC-220 add Basic and Cloze notes, preview them, and edit a note from the review screen', async ({ page }) => {
  await expect(page.getByLabel('Note type')).toHaveText(/Basic/);
  await expect(fieldHost(page, 'Front')).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // Basic, added with Ctrl/Cmd+Enter; the browser's bold command works inside the shadow root.
  await typeInto(page, fieldHost(page, 'Front'), 'Hund');
  await page.keyboard.press('ControlOrMeta+A');
  await page.getByRole('button', { name: 'Bold' }).click();
  await typeInto(page, fieldHost(page, 'Back'), 'dog');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.getByText('Note added.')).toBeVisible();
  expect(await count(page, 'deck:Default')).toBe(1);
  await expect.poll(() => editorHtml(fieldHost(page, 'Front'))).toBe('');

  // The same first field again: saved, with a duplicate warning.
  await typeInto(page, fieldHost(page, 'Front'), 'Hund');
  await typeInto(page, fieldHost(page, 'Back'), 'the dog');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText(/A note with the same first field already exists/)).toBeVisible();
  expect(await count(page, 'deck:Default')).toBe(2);

  // Cloze: the shortcut wraps the next text in c1; the preview shows front and back.
  await page.getByLabel('Note type').selectOption({ label: 'Cloze' });
  await expect(fieldHost(page, 'Text')).toBeVisible();
  await typeInto(page, fieldHost(page, 'Text'), 'The capital of France is ');
  await page.keyboard.press('ControlOrMeta+Shift+KeyC');
  await page.keyboard.type('Paris');
  // Browsers keep a typed trailing space as &nbsp;.
  await expect
    .poll(() => editorHtml(fieldHost(page, 'Text')))
    .toMatch(/^The capital of France is(&nbsp;| )\{\{c1::Paris\}\}$/);
  await page.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview.getByRole('region', { name: 'Card' })).toContainText(/France is\s\[\.\.\.\]/);
  await preview.getByRole('radio', { name: 'Back' }).check();
  await expect(preview.getByRole('region', { name: 'Card' })).toContainText(/France is\sParis/);
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Note added.').first()).toBeVisible();
  expect(await count(page, 'deck:Default note:Cloze')).toBe(1);

  // Edit from the review screen: E opens the note, the preview shows the change, Save returns
  // and the card shows the new text.
  await page.goto('./study/1');
  const card = page.getByRole('region', { name: 'Card', exact: true });
  await expect(card).toContainText('Hund');
  await page.keyboard.press('e');
  await expect(page.getByRole('heading', { level: 2, name: 'Edit note' })).toBeVisible();
  await expect(page).toHaveURL(/\/edit\/\d+$/);
  await expect.poll(() => editorHtml(fieldHost(page, 'Front'))).toMatch(/Hund/);
  expect(await axe(page)).toEqual([]);
  await typeInto(page, fieldHost(page, 'Front'), 'der Hund');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByRole('region', { name: 'Preview' }).getByRole('region', { name: 'Card' })).toContainText(
    'der Hund',
  );
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/study\/1$/);
  await expect(card).toContainText('der Hund');
});

test('TC-218 the editor text is at least 16 px and the cloze button numbers on', async ({ page }) => {
  const size = await fieldHost(page, 'Front').evaluate((element) => {
    const entry = window.__closedRoots?.find((r) => r.host === element);
    const editable = entry?.root.querySelector('[contenteditable="true"]');
    return editable ? Number.parseFloat(getComputedStyle(editable).fontSize) : 0;
  });
  expect(size).toBeGreaterThanOrEqual(16);
  for (const control of [
    page.getByLabel('Note type'),
    page.getByLabel('Deck'),
    page.getByRole('combobox', { name: 'Tags' }),
  ]) {
    expect(Number.parseFloat(await control.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  }

  await page.getByLabel('Note type').selectOption({ label: 'Cloze' });
  await typeInto(page, fieldHost(page, 'Text'), 'a b');
  await page.getByRole('button', { name: 'Cloze deletion' }).click();
  await page.keyboard.type('x');
  await page.keyboard.press('End');
  await page.getByRole('button', { name: 'Cloze deletion' }).click();
  await page.keyboard.type('y');
  await page.keyboard.press('End');
  await page.keyboard.press('ControlOrMeta+Shift+Alt+KeyC');
  await page.keyboard.type('z');
  await expect.poll(() => editorHtml(fieldHost(page, 'Text'))).toBe('a b{{c1::x}}{{c2::y}}{{c2::z}}');
});
