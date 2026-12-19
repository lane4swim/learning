// TC-219 (AC-IU-042-3; FR-052, FR-053, FR-061): an image pasted into a field or picked with the
// file picker is stored with media.add, inserted as <img src="name">, and shown in the editor and
// on the review screen, also offline. Runs against the GitHub-Pages-like server so the service
// worker (and its media route) is active.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { DIST, waitForOfflineReady } from '../pwa/helpers';
import { startPagesServer, type PagesServer } from '../pwa/pages-server';
import { PNG_GREY, PNG_RED, captureClosedRoots, editorHtml, fieldHost, getNote, noteIds, typeInto } from './helpers';

// A persistent profile: WebKit refuses Blobs in IndexedDB in ephemeral contexts.
const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({ playwright, browserName, launchOptions }, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'recall-editor-media-'));
    const context = await playwright[browserName].launchPersistentContext(dir, launchOptions);
    await use(context);
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  },
  page: async ({ context }, use) => {
    await use(context.pages()[0] ?? (await context.newPage()));
  },
});

let site: PagesServer;
test.beforeAll(async () => {
  site = await startPagesServer(DIST);
});
test.afterAll(async () => {
  await site.close();
});

/** Images in the field editor that loaded (natural width > 0), by their src. */
function loadedEditorImages(host: Locator): Promise<string[]> {
  return host.evaluate(async (element) => {
    const entry = window.__closedRoots?.find((r) => r.host === element);
    const images = [...(entry?.root.querySelectorAll('img') ?? [])];
    await Promise.all(images.map((img) => (img.complete ? Promise.resolve() : img.decode().catch(() => undefined))));
    return images.filter((img) => img.naturalWidth > 0).map((img) => img.getAttribute('src') ?? '');
  });
}

/** Pastes an image file into the field, as the clipboard does. */
async function pasteImage(host: Locator, name: string, bytes: Buffer): Promise<void> {
  await host.evaluate(
    (element, { fileName, data }) => {
      const entry = window.__closedRoots?.find((r) => r.host === element);
      const editable = entry?.root.querySelector('[contenteditable="true"]');
      if (!editable) throw new Error('no editor');
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(data)], fileName, { type: 'image/png' }));
      // Firefox copies a constructed ClipboardEvent's DataTransfer without its files, so the
      // event carries the transfer as its clipboardData property, as a real paste does.
      const paste = new Event('paste', { bubbles: true, cancelable: true, composed: true });
      Object.defineProperty(paste, 'clipboardData', { value: transfer });
      editable.dispatchEvent(paste);
    },
    { fileName: name, data: [...bytes] },
  );
}

test('TC-219 pasted and picked images are stored, inserted by name and shown, also offline', async ({
  page,
  context,
}) => {
  await captureClosedRoots(page);
  await page.goto(site.url);
  await waitForOfflineReady(page);
  await page.waitForFunction(() => window.__recall !== undefined);
  await page.goto(`${site.url}add`);
  await expect(page.getByRole('heading', { level: 2, name: 'Add note' })).toBeVisible();

  const front = fieldHost(page, 'Front');
  await typeInto(page, front, 'Katze');
  await page.getByLabel('Insert image').setInputFiles({ name: 'red cat.png', mimeType: 'image/png', buffer: PNG_RED });
  await expect.poll(() => editorHtml(front)).toContain('/learning/media/red%20cat.png');
  await pasteImage(front, 'grey.png', PNG_GREY);
  await expect.poll(() => editorHtml(front)).toContain('/learning/media/grey.png');
  await expect.poll(() => loadedEditorImages(front)).toHaveLength(2);

  await typeInto(page, fieldHost(page, 'Back'), 'cat');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Note added.')).toBeVisible();
  const [noteId] = await noteIds(page, 'deck:Default');
  if (noteId === undefined) throw new Error('note not added');
  const stored = (await getNote(page, noteId)).note.fields[0] ?? '';
  expect(stored).toMatch(/^Katze.*<img src="red cat\.png">.*<img src="grey\.png">/);

  const reviewImages = async (): Promise<number> =>
    page.getByRole('region', { name: 'Card', exact: true }).evaluate(async (region) => {
      const root = region.querySelector('.cardview-card')?.shadowRoot ?? null;
      const images = [...(root?.querySelectorAll('img') ?? [])];
      await Promise.all(images.map((img) => (img.complete ? Promise.resolve() : img.decode().catch(() => undefined))));
      return images.filter((img) => img.naturalWidth > 0).length;
    });
  await page.goto(`${site.url}study/1`);
  await expect(page.getByRole('region', { name: 'Card', exact: true })).toContainText('Katze');
  await expect.poll(reviewImages).toBe(2);

  // Offline: the review screen and the editor still show the stored images.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Card', exact: true })).toContainText('Katze');
  await expect.poll(reviewImages).toBe(2);
  await page.goto(`${site.url}edit/${String(noteId)}`);
  await expect(page.getByRole('heading', { level: 2, name: 'Edit note' })).toBeVisible();
  await expect.poll(() => loadedEditorImages(fieldHost(page, 'Front'))).toHaveLength(2);
});
