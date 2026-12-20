// TC-250 (AC-IU-039-2; FR-087, API-022): 'Optimise parameters' in the deck options runs with
// progress, can be cancelled, shows the old and new log loss and saves the parameters only when
// the user confirms; axe is clean. The collection is DS-02's decks and cards with a DS-04 review
// history (profile 'forgetful') on the cards of one preset, generated here and restored through
// import.run. Plan IU-039.
import type { Card, Deck, RevlogEntry } from '../../src/domain/model/types';
import { streamingSha256 } from '../../src/domain/backup/sha256';
import { writeBackup, type BackupSource } from '../../src/domain/backup/write';
import { PROFILES, simulateProfile } from '../../src/domain/scheduler/fsrs/simulate';
import { DS02, WRITE_OPTIONS, dataset } from '../../tools/gen-collections/collection';
import { axe, expect, test } from './study/helpers';

interface PresetDetails {
  preset: { fsrsParams6?: number[] };
}

async function collect<T>(chunks: AsyncIterable<ReadonlyArray<T>>): Promise<T[]> {
  const out: T[] = [];
  for await (const chunk of chunks) out.push(...chunk);
  return out;
}

/** DS-02 with its revlog replaced by a DS-04 history mapped onto the cards of the largest preset. */
async function backup(): Promise<{ bytes: Buffer; presetId: number }> {
  const { source } = dataset({ ...DS02, name: 'tc250', revlog: 0 });
  const decks: Deck[] = await collect(source.records('decks'));
  const cards: Card[] = await collect(source.records('cards'));
  const presetOf = new Map(decks.flatMap((d) => (d.dyn === 0 ? [[d.id, d.conf] as const] : [])));
  const byPreset = new Map<number, number[]>();
  for (const card of cards) {
    const preset = presetOf.get(card.did) ?? 1;
    byPreset.set(preset, [...(byPreset.get(preset) ?? []), card.id]);
  }
  const [presetId, ids] = [...byPreset].sort((a, b) => b[1].length - a[1].length)[0] ?? [1, []];
  const profile = PROFILES[1];
  if (!profile) throw new Error('no DS-04 profile');
  const history = simulateProfile(profile);
  const cid = new Map(history.cards.slice(0, ids.length).map((c, i) => [c.id, ids[i] ?? 0] as const));
  const revlog: RevlogEntry[] = history.revlog
    .filter((r) => cid.has(r.cid))
    .map((r) => ({ ...r, cid: cid.get(r.cid) ?? 0 }))
    .sort((a, b) => a.id - b.id);
  const replaced: BackupSource = {
    ...source,
    records: ((store) =>
      store === 'revlog'
        ? (async function* () {
            for (let i = 0; i < revlog.length; i += 1000) yield await Promise.resolve(revlog.slice(i, i + 1000));
          })()
        : source.records(store)) as BackupSource['records'],
  };
  const chunks: Uint8Array[] = [];
  await writeBackup(replaced, WRITE_OPTIONS, { createHasher: streamingSha256, write: (c) => chunks.push(c) });
  return { bytes: Buffer.concat(chunks), presetId };
}

test('TC-250 optimise FSRS parameters: progress, cancel, old and new log loss, save on confirmation', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const { bytes, presetId } = await backup();
  await page.route('**/__tc250.recall', (route) => route.fulfill({ body: bytes, contentType: 'application/zip' }));
  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);
  await page.evaluate(async () => {
    const blob = await (await fetch('__tc250.recall')).blob();
    const file = new File([blob], 'tc250.recall', { type: 'application/zip' });
    await window.__recall?.call('import.run', { kind: 'backup', file, options: {} });
  });
  const stored = async () =>
    ((await page.evaluate((id) => window.__recall?.call('presets.get', { presetId: id }), presetId)) as PresetDetails)
      .preset.fsrsParams6 ?? [];
  const before = await stored();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`./options/${String(presetId)}`);
  await expect(page.getByRole('heading', { level: 2, name: 'Deck options' })).toBeVisible();
  const optimise = page.getByRole('button', { name: 'Optimise parameters' });
  await expect(optimise).toBeEnabled();
  expect(await axe(page)).toEqual([]);

  // Cancel: the run stops and nothing is saved. Cancel at once: a run takes only seconds, and a
  // slow axe pass first (Firefox) could outlast it, leaving no Cancel button to press.
  await optimise.click();
  const running = page.getByRole('dialog', { name: 'Optimising FSRS parameters' });
  await expect(running).toBeVisible();
  await expect(running.getByRole('progressbar')).toBeVisible();
  await running.getByRole('button', { name: 'Cancel' }).click();
  await expect(running).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Optimised parameters' })).toBeHidden();
  expect(await stored()).toEqual(before);

  // Keep current: the result is shown, nothing is saved. axe checks the progress dialog while the
  // run goes on; should the run end during the scan, the page then shows the result dialog, which
  // must be clean as well.
  await optimise.click();
  await expect(running.getByRole('progressbar')).toBeVisible();
  expect(await axe(page)).toEqual([]);
  const result = page.getByRole('dialog', { name: 'Optimised parameters' });
  await expect(result).toBeVisible({ timeout: 120_000 });
  await expect(result).toContainText(/Computed from [\d,]+ reviews\./);
  const current = Number(await result.getByTestId('optimize-current').textContent());
  const optimised = Number(await result.getByTestId('optimize-new').textContent());
  expect(optimised).toBeGreaterThan(0);
  expect(optimised).toBeLessThan(current);
  expect(await axe(page)).toEqual([]);
  await result.getByRole('button', { name: 'Keep current' }).click();
  await expect(result).toBeHidden();
  expect(await stored()).toEqual(before);

  // Use parameters: saved to the preset (21 FSRS-6 values) and shown in the form.
  await optimise.click();
  await expect(result).toBeVisible({ timeout: 120_000 });
  await result.getByRole('button', { name: 'Use parameters' }).click();
  await expect(page.getByText('Optimised parameters saved.')).toBeVisible();
  await expect.poll(async () => (await stored()).length).toBe(21);
  const saved = await stored();
  expect(saved).not.toEqual(before);
  await expect(page.getByLabel('FSRS parameters')).toHaveValue(saved.join(', '));
});
