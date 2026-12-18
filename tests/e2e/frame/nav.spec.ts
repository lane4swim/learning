// TC-123: bottom bar below 640 px, left rail from 1024 px (compact rail in between); every item
// navigates; keyboard reachable; the navigation is a labelled landmark (§10.1).
import { expect, test, type Locator, type Page } from '@playwright/test';

const ITEMS = [
  { label: 'Decks', path: '/learning/' },
  { label: 'Add', path: '/learning/add' },
  { label: 'Browse', path: '/learning/browse' },
  { label: 'Stats', path: '/learning/stats' },
];
const MORE = [
  { label: 'Note types', path: '/learning/notetypes' },
  { label: 'Import', path: '/learning/import' },
  { label: 'Export', path: '/learning/export' },
  { label: 'Backups', path: '/learning/backups' },
  { label: 'Settings', path: '/learning/settings' },
  { label: 'Help', path: '/learning/help' },
  { label: 'About', path: '/learning/about' },
];

/** A located element's box; fails the test if it is not rendered. */
async function boxOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('element has no box');
  return box;
}

async function open(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

test.describe('TC-123 navigation layout', () => {
  test('is a bottom bar at 320 px', async ({ page }) => {
    await open(page, 320);
    const box = await boxOf(page.getByRole('navigation', { name: 'Main navigation' }));
    expect(box.width).toBeGreaterThanOrEqual(319);
    expect(box.y + box.height).toBeGreaterThanOrEqual(799);
    expect(box.height).toBeLessThan(120);
  });

  for (const width of [800, 1280]) {
    test(`is a left rail at ${String(width)} px`, async ({ page }) => {
      await open(page, width);
      const box = await boxOf(page.getByRole('navigation', { name: 'Main navigation' }));
      expect(box.x).toBe(0);
      expect(box.height).toBeGreaterThanOrEqual(700);
      expect(box.width).toBeLessThan(width / 3);
    });
  }

  test('every item has a touch target of at least 44×44 px at 320 px', async ({ page }) => {
    await open(page, 320);
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    for (const item of [
      ...ITEMS.map((i) => nav.getByRole('link', { name: i.label })),
      nav.getByRole('button', { name: 'More' }),
    ]) {
      const box = await boxOf(item);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe('TC-123 navigation behaviour', () => {
  for (const width of [320, 1280]) {
    test(`every item navigates at ${String(width)} px`, async ({ page }) => {
      await open(page, width);
      const nav = page.getByRole('navigation', { name: 'Main navigation' });
      for (const item of ITEMS.toReversed()) {
        await nav.getByRole('link', { name: item.label }).click();
        await expect(page).toHaveURL((url) => url.pathname === item.path);
        await expect(nav.getByRole('link', { name: item.label })).toHaveAttribute('aria-current', 'page');
        await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
      }
      for (const item of MORE) {
        await nav.getByRole('button', { name: 'More' }).click();
        await nav.getByRole('link', { name: item.label }).click();
        await expect(page).toHaveURL((url) => url.pathname === item.path);
        await expect(nav.getByRole('link', { name: item.label })).toBeHidden();
      }
    });
  }

  test('back and forward restore the screen', async ({ page }) => {
    await open(page, 1280);
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await nav.getByRole('link', { name: 'Stats' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Statistics' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { level: 2, name: 'Decks' })).toBeVisible();
    await page.goForward();
    await expect(page.getByRole('heading', { level: 2, name: 'Statistics' })).toBeVisible();
  });

  test('an unknown path shows the not-found screen', async ({ page }) => {
    await page.goto('./no-such-screen');
    await expect(page.getByRole('heading', { level: 2, name: 'Page not found' })).toBeVisible();
  });

  test('is reachable with the keyboard, starting with a skip link', async ({ page }) => {
    await open(page, 1280);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await page.keyboard.press('Tab');
    await expect(nav.getByRole('link', { name: 'Decks' })).toBeFocused();
    for (const label of ['Add', 'Browse', 'Stats']) {
      await page.keyboard.press('Tab');
      await expect(nav.getByRole('link', { name: label })).toBeFocused();
    }
    await page.keyboard.press('Tab');
    await expect(nav.getByRole('button', { name: 'More' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(nav.getByRole('button', { name: 'More' })).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(nav.getByRole('link', { name: 'Note types' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL((url) => url.pathname === '/learning/notetypes');
    await page.keyboard.press('Escape');
  });
});
