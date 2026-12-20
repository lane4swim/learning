// #66 (TC-242, WCAG 1.4.3): in the dark theme the form controls take their background from the
// tokens, not from the browser's own dark control colour, so axe finds no contrast violation on
// the Add note screen and the selects keep at least 4.5:1.
import { axe, expect, test } from '../study/helpers';

test.use({ colorScheme: 'dark' });

test('#66 Add note in the dark theme: selects and inputs use the token colours, axe passes', async ({ page }) => {
  await page.goto('./add');
  await page.waitForFunction(() => window.__recall !== undefined);
  await expect(page.getByRole('heading', { level: 2, name: 'Add note' })).toBeVisible();
  await expect(page.getByLabel('Note type')).toHaveText(/Basic/);

  const colours = await page.evaluate(() => {
    const token = (name: string) => {
      const probe = document.createElement('span');
      probe.style.color = `var(${name})`;
      document.body.append(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    };
    const select = document.querySelector('.note-editor select');
    if (!select) throw new Error('no select on the Add note screen');
    const style = getComputedStyle(select);
    return {
      bg: token('--color-bg'),
      text: token('--color-text'),
      background: style.backgroundColor,
      color: style.color,
    };
  });
  expect(colours.background).toBe(colours.bg);
  expect(colours.color).toBe(colours.text);
  expect(await axe(page)).toEqual([]);
});
