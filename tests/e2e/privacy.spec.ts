// TC-093 (NFR-PRIV-001, NFR-SEC-002): no request leaves the app's origin during a full study session
// over the DS-03 decks, whose cards carry remote images, remote CSS (@import, url()) and, in an extra
// note, remote audio. Requests are recorded from the page, its dedicated workers and the service
// worker (context-level `request` events). Plan IU-050.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, Request } from '@playwright/test';
import { DS03_DIR, readInventory, readNotetypeFile, type Ds03File } from '../fixtures/ds03/load';
import { expect, studyFromDecks, test } from './study/helpers';

interface Recorded {
  url: string;
  from: string;
}

function origin(request: Request): string {
  if (request.serviceWorker()) return 'service worker';
  try {
    request.frame(); // throws when no frame is known (e.g. a worker's request)
    return 'page';
  } catch {
    return 'worker';
  }
}

/** True for a request that stays on the device or on the app's own origin. */
function local(url: string, appOrigin: string): boolean {
  if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('about:')) return true;
  return new URL(url).origin === appOrigin;
}

/** Remote audio on top of DS-03, which has remote images and CSS but no remote sound. */
const REMOTE_AUDIO: readonly [string, string] = [
  'Remote audio <audio src="https://audio.example.com/a.mp3" autoplay></audio>',
  '[sound:https://audio.example.com/b.mp3] <video src="https://video.example.com/v.mp4" autoplay></video>',
];

async function call(page: Page, method: string, params: unknown): Promise<unknown> {
  return page.evaluate(([m, p]) => window.__recall?.call(m, p), [method, params] as const);
}

/** Adds a DS-03 note type by cloning the stock type of its kind and saving the DS-03 definition. */
async function addNotetype(page: Page, file: Ds03File): Promise<number> {
  const stock = file.type === 1 ? 'Cloze' : 'Basic';
  const clone = (await call(page, 'notetypes.clone', { stock, name: file.name })) as {
    id: number;
    flds: Array<{ ord: number }>;
    tmpls: Array<{ ord: number }>;
  };
  const ordAt = (list: ReadonlyArray<{ ord: number }>, i: number): number | null => list[i]?.ord ?? null;
  await call(page, 'notetypes.save', {
    notetype: {
      id: clone.id,
      name: file.name,
      css: file.css,
      sortf: file.sortf,
      flds: file.flds.map((name, i) => ({ name, ord: ordAt(clone.flds, i) })),
      tmpls: file.tmpls.map((t, i) => ({ name: t.name, ord: ordAt(clone.tmpls, i), qfmt: t.qfmt, afmt: t.afmt })),
    },
  });
  return clone.id;
}

test('TC-093 a full study session over DS-03 sends no request off the origin', async ({
  page,
  context,
  baseURL,
  browserName,
}) => {
  test.setTimeout(120_000);
  const appOrigin = new URL(baseURL ?? 'http://localhost:4173/').origin;
  const requests: Recorded[] = [];
  context.on('request', (request) => requests.push({ url: request.url(), from: origin(request) }));

  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

  // Seed: one deck, every DS-03 note type with its notes, the DS-03 media and the remote-audio note.
  const deck = (await call(page, 'decks.create', { name: 'DS-03' })) as { id: number };
  let remoteId = 0;
  for (const entry of readInventory().notetypes) {
    const file = readNotetypeFile(entry.file);
    const id = await addNotetype(page, file);
    if (file.name === 'DS03 Remote resources') remoteId = id;
    for (const note of file.notes)
      await call(page, 'notes.add', { notetypeId: id, deckId: deck.id, fields: note.fields, tags: note.tags });
  }
  expect(remoteId).toBeGreaterThan(0);
  await call(page, 'notes.add', { notetypeId: remoteId, deckId: deck.id, fields: [...REMOTE_AUDIO] });
  for (const name of ['cat.svg', 'flag.svg']) {
    const bytes = [...readFileSync(join(DS03_DIR, 'media', name))];
    await page.evaluate(([n, b]) => window.__recall?.call('media.add', { name: n, bytes: new Uint8Array(b) }), [
      name,
      bytes,
    ] as const);
  }

  // Study every card through the review screen: reveal each answer and rate it Easy.
  await page.reload();
  await page.waitForFunction(() => window.__recall !== undefined);
  await studyFromDecks(page, 'DS-03');
  const show = page.getByRole('button', { name: 'Show answer' });
  const done = page.getByRole('heading', { name: 'Congratulations!' });
  let studied = 0;
  for (; studied < 100; studied++) {
    await expect(show.or(done)).toBeVisible();
    if (await done.isVisible()) break;
    await show.click();
    // Let the answer side load whatever it would load.
    await page.waitForLoadState('networkidle');
    await page.getByRole('group', { name: 'Rate your answer' }).getByRole('button', { name: /^Easy/ }).click();
  }
  expect(studied).toBeGreaterThanOrEqual(13);
  await page.waitForLoadState('networkidle');

  const offOrigin = requests.filter((r) => !local(r.url, appOrigin)).map((r) => `${r.from} ${r.url}`);
  expect(offOrigin).toEqual([]);
  // The recording sees the page; Chromium also reports the service worker's own fetches.
  expect(requests.some((r) => r.from === 'page')).toBe(true);
  if (browserName === 'chromium') expect(requests.some((r) => r.from === 'service worker')).toBe(true);
});
