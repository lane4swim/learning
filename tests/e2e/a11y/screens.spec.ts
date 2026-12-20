// TC-242 (NFR-A11Y-001…003, plan IU-050): axe over every route of spec §10.1 and the main dialogs,
// in English and German, light and dark. Theme and language are chosen on the settings screen
// (IU-052), as a user does. Labels come from the locale files, so the same steps run in both
// languages. Reduced motion, so that axe does not sample colours in the middle of a transition.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { axe, csv, expect, importNotes, test } from '../study/helpers';

type Lang = 'en' | 'de';
type Theme = 'light' | 'dark';

const I18N = join(process.cwd(), 'src/ui/i18n');
const cache = new Map<string, Record<string, string>>();

/** The UI string `area.key` in `lang`, with simple {name} placeholders filled. */
function tr(lang: Lang, id: string, vars: Record<string, string> = {}): string {
  const dot = id.indexOf('.');
  const area = id.slice(0, dot);
  const file = `${lang}/${area}`;
  let strings = cache.get(file);
  if (!strings) {
    strings = JSON.parse(readFileSync(join(I18N, `${file}.json`), 'utf8')) as Record<string, string>;
    cache.set(file, strings);
  }
  const text = strings[id.slice(dot + 1)];
  if (text === undefined) throw new Error(`no string ${id} in ${lang}`);
  return text.replace(/\{(\w+)\}/g, (all, name: string) => vars[name] ?? all);
}

/** A regular expression for the whole of `area.key`, any value in place of each placeholder. */
function pattern(lang: Lang, id: string): RegExp {
  const parts = tr(lang, id).split(/\{\w+\}/);
  return new RegExp(`^${parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`);
}

async function call<T>(page: Page, method: string, params: unknown): Promise<T> {
  return (await page.evaluate(([m, p]) => window.__recall?.call(m, p), [method, params] as const)) as T;
}

async function settled(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
}

async function check(page: Page, where: string, violations: string[]): Promise<void> {
  for (const v of await axe(page)) violations.push(`${where}: ${v}`);
}

async function dialog(page: Page, lang: Lang, titleId: string, where: string, violations: string[]): Promise<void> {
  const open: Locator = page.getByRole('dialog', { name: tr(lang, titleId) });
  await expect(open).toBeVisible();
  await check(page, where, violations);
  await page.keyboard.press('Escape');
  await expect(open).toBeHidden();
}

interface Seed {
  deck: number;
  empty: number;
  note: number;
  card: number;
  notetype: number;
}

async function seed(page: Page): Promise<Seed> {
  const deck = await importNotes(
    page,
    'Axe',
    csv('Axe', [
      ['Hund', 'dog'],
      ['Katze', 'cat'],
    ]),
  );
  const empty = (await call<{ id: number }>(page, 'decks.create', { name: 'Leer' })).id;
  const found = await call<{ rows: Array<{ id: number }> }>(page, 'search.run', {
    query: 'deck:Axe',
    limit: 1,
  });
  const card = found.rows[0]?.id ?? 0;
  const note = (await call<{ note: { id: number } }>(page, 'card.info', { cardId: card })).note.id;
  const types = await call<Array<{ id: number; name: string }>>(page, 'notetypes.list', {});
  const notetype = types.find((t) => t.name === 'Basic')?.id ?? 0;
  await call(page, 'backup.create', { includeMedia: false });
  expect(card && note && notetype).toBeTruthy();
  return { deck, empty, note, card, notetype };
}

async function choose(page: Page, lang: Lang, theme: Theme): Promise<void> {
  await page.goto('./settings');
  await settled(page);
  await page
    .getByRole('radio', { name: tr('en', theme === 'light' ? 'settings.theme.light' : 'settings.theme.dark') })
    .check();
  await page.getByRole('combobox', { name: tr('en', 'settings.language') }).selectOption(lang);
  await expect(page.getByRole('heading', { level: 2, name: tr(lang, 'nav.settings') })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  // The screen applies a choice at once and stores it after; wait until the worker has both, so
  // the next navigation cannot cut off a save in flight.
  await expect
    .poll(async () => {
      const state = await call<{ settings: { theme: string; language: string } }>(page, 'settings.get', {});
      return [state.settings.theme, state.settings.language];
    })
    .toEqual([theme, lang]);
}

for (const lang of ['en', 'de'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`TC-242 every route and main dialog has no axe violations (${lang}, ${theme})`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1280, height: 900 });
      const s = await seed(page);
      await choose(page, lang, theme);
      const violations: string[] = [];

      const routes: Array<[string, string]> = [
        ['decks', './'],
        ['deck', `./deck/${String(s.deck)}`],
        ['add', './add'],
        ['edit', `./edit/${String(s.note)}`],
        ['browse', './browse'],
        ['notetypes', './notetypes'],
        ['notetype', `./notetypes/${String(s.notetype)}`],
        ['options', './options/1'],
        ['stats', './stats'],
        ['import', './import'],
        ['export', './export'],
        ['settings', './settings'],
        ['backups', './backups'],
        ['help', './help'],
        ['about', './about'],
        ['not-found', './no-such-page'],
        ['congratulations', `./study/${String(s.empty)}`],
      ];
      for (const [name, url] of routes) {
        await page.goto(url);
        await settled(page);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await check(page, name, violations);
      }

      // The review screen, question and answer side.
      await page.goto(`./study/${String(s.deck)}`);
      const show = page.getByRole('button', { name: tr(lang, 'study.showAnswer') });
      await expect(show).toBeVisible();
      await check(page, 'study question', violations);
      await show.click();
      await expect(page.getByRole('group', { name: tr(lang, 'study.rateGroup') })).toBeVisible();
      await check(page, 'study answer', violations);

      // Deck dialogs.
      await page.goto('./');
      await settled(page);
      await page
        .getByRole('button', { name: tr(lang, 'decks.create') })
        .first()
        .click();
      await dialog(page, lang, 'decks.createTitle', 'create deck', violations);
      for (const [item, title] of [
        ['decks.rename', 'decks.renameTitle'],
        ['decks.delete', 'decks.deleteTitle'],
      ] as const) {
        await page.getByRole('button', { name: tr(lang, 'decks.options', { name: 'Leer' }) }).click();
        await page.getByRole('menuitem', { name: tr(lang, item) }).click();
        await dialog(page, lang, title, title, violations);
      }

      // Note types and presets.
      await page.goto('./notetypes');
      await settled(page);
      await page.getByRole('button', { name: tr(lang, 'notetypes.add') }).click();
      await dialog(page, lang, 'notetypes.addTitle', 'add note type', violations);
      await page.goto('./options/1');
      await settled(page);
      await page.getByRole('button', { name: tr(lang, 'options.add') }).click();
      await dialog(page, lang, 'options.addTitle', 'add preset', violations);

      // Browser: card info and set due date.
      await page.goto(`./browse?q=${encodeURIComponent(`cid:${String(s.card)}`)}&info=1`);
      await dialog(page, lang, 'browseExtras.cardInfoTitle', 'card info', violations);
      await page.getByRole('button', { name: tr(lang, 'browse.selectAll') }).click();
      await page.getByRole('button', { name: tr(lang, 'browse.actions') }).click();
      await page.getByRole('menuitem', { name: tr(lang, 'browseExtras.actionSetDue') }).click();
      await dialog(page, lang, 'browseExtras.setDueTitle', 'set due date', violations);

      // Backups: restore and check collection (confirmations only).
      await page.goto('./backups');
      await settled(page);
      await page
        .getByRole('button', { name: pattern(lang, 'backups.restoreLabel') })
        .first()
        .click();
      await dialog(page, lang, 'backups.restoreTitle', 'restore backup', violations);
      await page
        .getByRole('region', { name: tr(lang, 'backups.maintenance') })
        .getByRole('button', { name: tr(lang, 'backups.checkCollection') })
        .click();
      await dialog(page, lang, 'backups.checkCollection', 'check collection', violations);

      // Settings: the wipe confirmation.
      await page.goto('./settings');
      await settled(page);
      await page.getByRole('button', { name: tr(lang, 'settings.wipe') }).click();
      await dialog(page, lang, 'settings.wipeTitle', 'delete all data', violations);

      expect(violations).toEqual([]);
    });
  }
}
