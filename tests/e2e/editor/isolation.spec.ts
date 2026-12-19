// TC-244 (AC-IU-042-2; D-51, SEC-002, browser part): the editable area lives in a closed shadow
// root; hostile field HTML runs nothing when it is loaded, reaches neither the page nor the stored
// note after a save, and neither page CSS nor the note type's card CSS styles the editor.
import { expect, test } from '../study/helpers';
import { captureClosedRoots, editorHtml, fieldHost, getNote, notetypeId, typeInto } from './helpers';

declare global {
  interface Window {
    __pwned?: unknown;
  }
}

const HOSTILE =
  '<img src="x.png" onerror="window.__pwned = 1"><script>window.__pwned = 2</script>' +
  '<style>* { color: rgb(255, 0, 0) !important }</style><iframe src="javascript:parent.__pwned = 3"></iframe>' +
  '<a href="javascript:window.__pwned = 4">link</a><img src="https://tracker.invalid/p.gif">' +
  '<form action="https://evil.invalid"><input name="q"></form><b onmouseover="window.__pwned = 5">Hund</b>';

test('TC-244 hostile field HTML is cleaned on load and on save; outside CSS does not reach the editor', async ({
  page,
}) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://localhost') && !request.url().startsWith('data:'))
      foreign.push(request.url());
  });
  await captureClosedRoots(page);
  await page.goto('./add');
  await page.waitForFunction(() => window.__recall !== undefined);
  // The app has opened (and created) the collection once the Add screen lists the note types.
  await expect(page.getByLabel('Note type')).toHaveText(/Basic/);
  const mid = await notetypeId(page, 'Basic');
  const { noteId } = (await page.evaluate(
    ({ mid: notetype, front }) =>
      window.__recall?.call('notes.add', { notetypeId: notetype, deckId: 1, fields: [front, 'dog'], tags: [] }),
    { mid, front: HOSTILE },
  )) as { noteId: number };

  await page.goto(`./edit/${String(noteId)}`);
  await expect(page.getByRole('heading', { level: 2, name: 'Edit note' })).toBeVisible();
  const front = fieldHost(page, 'Front');
  await expect.poll(() => editorHtml(front)).toMatch(/Hund/);
  // Page CSS that would restyle everything. Added once the editor has loaded the field: while the
  // sanitiser parses the hostile HTML, Chrome logs the blocked inline handlers as CSP errors, and
  // addStyleTag fails on any CSP error logged during the call.
  await page.addStyleTag({
    content: '* { color: rgb(255, 0, 0) !important; font-size: 5px !important; font-family: monospace !important }',
  });

  // Closed root: page scripts see no shadow root, and only the editor's own style element.
  expect(await front.evaluate((host) => host.shadowRoot)).toBeNull();
  const html = await editorHtml(front);
  expect(html).not.toMatch(/script|onerror|onmouseover|style|iframe|javascript:|form|input|tracker/i);
  expect(html).toContain('<b>Hund</b>');
  const styles = await front.evaluate((host) => {
    const entry = window.__closedRoots?.find((r) => r.host === host);
    const editable = entry?.root.querySelector('[contenteditable="true"]');
    if (!editable) return null;
    const style = getComputedStyle(editable);
    return {
      color: style.color,
      fontSize: Number.parseFloat(style.fontSize),
      fontFamily: style.fontFamily,
      styleElements: entry?.root.querySelectorAll('style').length,
    };
  });
  expect(styles).not.toBeNull();
  expect(styles?.color).not.toBe('rgb(255, 0, 0)');
  expect(styles?.fontSize).toBeGreaterThanOrEqual(16);
  expect(styles?.fontFamily).not.toBe('monospace');
  expect(styles?.styleElements).toBe(1);

  // Saving an edit stores only what the profile allows.
  await typeInto(page, fieldHost(page, 'Back'), 'the dog');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/add$/); // back to the previous screen, a fresh page load here
  await page.waitForFunction(() => window.__recall !== undefined);
  await expect.poll(async () => (await getNote(page, noteId)).note.fields[1]).toBe('the dog');
  const stored = (await getNote(page, noteId)).note.fields[0] ?? '';
  expect(stored).not.toMatch(/script|onerror|onmouseover|style|iframe|javascript:|form|input|tracker/i);
  expect(stored).toContain('<b>Hund</b>');
  expect(stored).toContain('<img src="x.png">');

  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
  expect(foreign).toEqual([]);
});
