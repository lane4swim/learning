// Shared steps of the editor E2E tests (IU-042). The field editor keeps its editable area in a
// closed shadow root (D-51), which page scripts cannot reach; an init script records the closed
// roots as they are attached, so the tests can read the editor content and check its styles.
import type { Locator, Page } from '@playwright/test';

declare global {
  interface Window {
    __closedRoots?: Array<{ host: Element; root: ShadowRoot }>;
  }
}

/** Must run before the page loads the app. */
export async function captureClosedRoots(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = Element.prototype.attachShadow; // eslint-disable-line @typescript-eslint/unbound-method
    window.__closedRoots = [];
    Element.prototype.attachShadow = function attachShadow(this: Element, init: ShadowRootInit) {
      const root = original.call(this, init);
      if (init.mode === 'closed') window.__closedRoots?.push({ host: this, root });
      return root;
    };
  });
}

/** The field editor of the field labelled `name` (the host element in the light DOM). */
export function fieldHost(page: Page, name: string): Locator {
  return page.getByRole('group', { name, exact: true }).locator('.field-editor__host');
}

/** The editable area's innerHTML (display form: images point at the media route). */
export function editorHtml(host: Locator): Promise<string> {
  return host.evaluate((element) => {
    const entry = window.__closedRoots?.find((r) => r.host === element);
    return entry?.root.querySelector('[contenteditable="true"]')?.innerHTML ?? '<no closed root>';
  });
}

/** Replaces a field's content by typing, as a user does. */
export async function typeInto(page: Page, host: Locator, text: string): Promise<void> {
  await host.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.type(text);
}

export interface NotetypeSummary {
  id: number;
  name: string;
  type: 0 | 1;
  fields: string[];
}

export async function notetypeId(page: Page, name: string): Promise<number> {
  const list = (await page.evaluate(() => window.__recall?.call('notetypes.list', {}))) as NotetypeSummary[];
  const found = list.find((nt) => nt.name === name);
  if (!found) throw new Error(`note type ${name} not found`);
  return found.id;
}

export interface StoredNote {
  note: { id: number; mid: number; fields: string[]; tags: string[] };
  cardIds: number[];
}

export function getNote(page: Page, noteId: number): Promise<StoredNote> {
  return page.evaluate((id) => window.__recall?.call('notes.get', { noteId: id }), noteId) as Promise<StoredNote>;
}

/** Number of cards a search finds (the total comes from a `limit: 0` call). */
export async function count(page: Page, query: string): Promise<number> {
  const result = (await page.evaluate((q) => window.__recall?.call('search.run', { query: q, limit: 0 }), query)) as {
    total: number;
  };
  return result.total;
}

/** Note ids of the cards a search finds. */
export async function noteIds(page: Page, query: string): Promise<number[]> {
  const result = (await page.evaluate((q) => window.__recall?.call('search.run', { query: q, limit: 50 }), query)) as {
    rows: Array<{ nid: number }>;
  };
  return [...new Set(result.rows.map((row) => row.nid))];
}

/** A 1×1 PNG (red), and a second one (grey) with other content. */
export const PNG_RED = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
export const PNG_GREY = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
