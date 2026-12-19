// TC-227 (AC-IU-045-3; FR-029, FR-030, FR-086, US-011, US-012): deck options change the next
// queue at once; invalid values show inline errors and are not saved; switching FSRS on computes
// memory states with progress; axe finds nothing on the screen.
import { axe, csv, expect, importNotes, test } from './study/helpers';

interface Overview {
  counts: { new: number; learn: number; review: number };
  presetId: number;
}

const NOTES = Array.from({ length: 30 }, (_, i) => [`front ${String(i)}`, `back ${String(i)}`] as const);

test('TC-227 deck options: limits and steps take effect, invalid values are refused, FSRS computes states', async ({
  page,
}) => {
  const id = await importNotes(page, 'Options', csv('Options', NOTES));
  const overview = () =>
    page.evaluate((deck) => window.__recall?.call('decks.overview', { id: deck }), id) as Promise<Overview>;
  expect((await overview()).counts.new).toBe(20);

  await page.goto(`./deck/${String(id)}`);
  await page.getByRole('link', { name: 'Deck options' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Deck options' })).toBeVisible();
  await expect(page.getByLabel('Preset', { exact: true })).toHaveValue(String((await overview()).presetId));
  await expect(page.getByRole('checkbox', { name: 'Options' })).toBeChecked();
  expect(await axe(page)).toEqual([]);

  // Valid changes save and change the queue.
  await page.getByLabel('New cards/day').fill('5');
  await page.getByLabel('Learning steps', { exact: true }).fill('2m 1h');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Options saved.')).toBeVisible();
  await expect.poll(async () => (await overview()).counts.new).toBe(5);
  await page.goto(`./study/${String(id)}`);
  await page.getByRole('button', { name: 'Show answer' }).click();
  const group = page.getByRole('group', { name: 'Rate your answer' });
  await expect(group.getByRole('button', { name: /^Again/ })).toContainText('2');

  // Invalid values: inline errors, nothing saved.
  await page.goto(`./options/${String((await overview()).presetId)}`);
  await page.getByLabel('New cards/day').fill('many');
  await page.getByLabel('Learning steps', { exact: true }).fill('0m');
  await page.getByLabel('Desired retention').fill('0.5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByLabel('New cards/day')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('New cards/day')).toBeFocused();
  await expect(page.getByText('Enter a number.')).toBeVisible();
  await expect(page.getByText('Every step must be longer than 0.')).toBeVisible();
  await expect(page.getByLabel('Desired retention')).toHaveAttribute('aria-invalid', 'true');
  expect(await axe(page)).toEqual([]);
  const stored = (await page.evaluate((presetId) => window.__recall?.call('presets.get', { presetId }), 1)) as {
    preset: { new: { perDay: number; delays: number[] }; desiredRetention: number };
  };
  expect(stored.preset.new).toMatchObject({ perDay: 5, delays: [2, 60] });
  expect(stored.preset.desiredRetention).toBe(0.9);

  // FSRS: collection-wide switch, memory states computed with progress.
  await page.reload();
  await page.getByRole('checkbox', { name: 'Use FSRS (all presets)' }).check();
  await expect(page.getByRole('status').filter({ hasText: 'Memory states computed for' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Use FSRS (all presets)' })).toBeChecked();
  const fsrs = (await page.evaluate(() => window.__recall?.call('presets.get', { presetId: 1 }))) as { fsrs: boolean };
  expect(fsrs.fsrs).toBe(true);
  expect(await axe(page)).toEqual([]);
});

test('TC-227 presets: add, assign a deck, delete moves the deck back to Default', async ({ page }) => {
  const id = await importNotes(page, 'Moving', csv('Moving', [['a', 'b']]));
  await page.goto('./options/1');
  await page.getByRole('button', { name: 'Add preset' }).click();
  await page.getByRole('dialog', { name: 'Add preset' }).getByLabel('Preset name').fill('Light');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByLabel('Preset name')).toHaveValue('Light');
  await page.getByRole('checkbox', { name: 'Moving' }).check();
  await expect(page.getByRole('checkbox', { name: 'Moving' })).toBeChecked();
  const presetOf = async () =>
    ((await page.evaluate((deck) => window.__recall?.call('decks.overview', { id: deck }), id)) as Overview).presetId;
  expect(await presetOf()).not.toBe(1);

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog', { name: 'Delete preset' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/options\/1$/);
  expect(await presetOf()).toBe(1);
  await expect(page.getByRole('button', { name: 'Delete' })).toBeDisabled();
});
