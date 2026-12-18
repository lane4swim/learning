// TC-186 (plan IU-015, spec §14.2): the dataset generators are deterministic — the same seed
// yields byte-identical backups; another seed yields another collection.
import { describe, expect, it } from 'vitest';
import { streamingSha256 } from '../../../src/domain/backup/sha256';
import { DS02, DS06, datasetBytes, writeDataset } from '../../../tools/gen-collections/collection';

/** SHA-256 of the backup a generator writes, without keeping the bytes. */
async function digestOf(spec: typeof DS02, seed?: number): Promise<{ sha256: string; size: number }> {
  const hash = streamingSha256();
  let size = 0;
  await writeDataset(
    spec,
    (chunk) => {
      hash.update(chunk);
      size += chunk.length;
    },
    seed,
  );
  return { sha256: await hash.digest(), size };
}

describe('TC-186 generators are deterministic', () => {
  it('DS-02: the same seed gives byte-identical backups', async () => {
    const a = await datasetBytes(DS02);
    const b = await datasetBytes(DS02);
    expect(a.bytes.length).toBeGreaterThan(0);
    expect(Buffer.from(a.bytes).equals(Buffer.from(b.bytes))).toBe(true);
    expect(a.manifest).toEqual(b.manifest);
  });

  it('DS-02: another seed gives another collection with the same counts', async () => {
    const a = await datasetBytes(DS02, 1);
    const b = await datasetBytes(DS02, 2);
    // §14.2 fixes notes and revlog; the card count follows the drawn cloze numbers.
    const fixed = (c: typeof a.manifest.counts) => ({ notes: c.notes, revlog: c.revlog, media: c.media });
    expect(fixed(a.manifest.counts)).toEqual(fixed(b.manifest.counts));
    expect(a.manifest.files['notes.jsonl']?.sha256).not.toBe(b.manifest.files['notes.jsonl']?.sha256);
  });

  // DS-06 writes 2.3M records twice: run with `npm run test:ds06` (CI job), not in the default run.
  it.runIf(process.env.RECALL_DS06 === '1')(
    'DS-06: the same seed gives byte-identical backups',
    async () => {
      const a = await digestOf(DS06);
      const b = await digestOf(DS06);
      expect(a).toEqual(b);
    },
    30 * 60_000,
  );
});
