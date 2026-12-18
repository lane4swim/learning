// Shared steps of the review E2E tests (IU-022). They run against the `--mode e2e` build, whose
// window.__recall hook (declared in tests/e2e/durability.spec.ts) reads the collection.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * A persistent profile, as an installed app has: WebKit refuses Blobs in IndexedDB in ephemeral
 * contexts, which Playwright uses by default, and the automatic backup after an import stores one.
 */
export const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({ playwright, browserName, launchOptions, baseURL }, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'recall-study-profile-'));
    const context = await playwright[browserName].launchPersistentContext(dir, {
      ...launchOptions,
      ...(baseURL === undefined ? {} : { baseURL }),
    });
    await use(context);
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  },
  page: async ({ context }, use) => {
    await use(context.pages()[0] ?? (await context.newPage()));
  },
});

export { expect };

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export async function axe(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

/** A comma-separated Basic file for `deck` with the given front/back pairs. */
export function csv(deck: string, notes: ReadonlyArray<readonly [string, string]>): string {
  const lines = ['#separator:comma', '#html:false', '#notetype:Basic', `#deck:${deck}`];
  for (const [front, back] of notes) lines.push(`${front},${back}`);
  return `${lines.join('\n')}\n`;
}

/**
 * Imports a text file through the import screen (SCR-010) and returns the id of `deck`.
 * `start` is the app's start URL (the e2e build by default).
 */
export async function importNotes(page: Page, deck: string, text: string, start = './'): Promise<number> {
  await page.goto(`${start}import`);
  await page.waitForFunction(() => window.__recall !== undefined);
  await expect(page.getByRole('heading', { level: 2, name: 'Import' })).toBeVisible();
  await page.getByLabel('Choose a file').setInputFiles({
    name: `${deck}.csv`,
    mimeType: 'text/csv',
    buffer: Buffer.from(text, 'utf8'),
  });
  await page.getByRole('button', { name: /^Import$/ }).click();
  await expect(page.getByRole('region', { name: 'Import finished' })).toBeVisible();
  return deckId(page, deck);
}

interface TreeNode {
  id: number;
  name: string;
  children: TreeNode[];
}

export async function deckId(page: Page, name: string): Promise<number> {
  const tree = (await page.evaluate(() => window.__recall?.call('decks.tree', {}))) as TreeNode[];
  const find = (nodes: TreeNode[]): TreeNode | undefined => {
    for (const node of nodes) {
      if (node.name === name) return node;
      const hit = find(node.children);
      if (hit) return hit;
    }
    return undefined;
  };
  const node = find(tree);
  if (!node) throw new Error(`deck ${name} not found`);
  return node.id;
}

/** Cards of `deck` answered today, from the revlog (search `rated:1`). */
export async function answeredToday(page: Page, deck: string): Promise<number> {
  const result = (await page.evaluate(
    (query) => window.__recall?.call('search.run', { query, limit: 0 }),
    `deck:"${deck}" rated:1`,
  )) as { total: number };
  return result.total;
}

/** Opens the deck overview from the deck list and starts studying. */
export async function studyFromDecks(page: Page, deck: string): Promise<void> {
  await page.getByRole('link', { name: 'Decks' }).first().click();
  await page.getByRole('link', { name: deck, exact: true }).click();
  await page.getByRole('link', { name: 'Study now' }).click();
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
}
