// TC-187 for DS-06 (plan IU-015, spec §14.2): 100k notes, 200k cards, 2M revlog; the backup
// restores and passes the integrity check. Generated, not committed; slow, so it runs only with
// RECALL_DS06=1 (`npm run test:ds06`, a CI job), not in the default unit run.
import { afterEach, describe, expect, it } from 'vitest';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { DS06, datasetBytes } from '../../../tools/gen-collections/collection';
import { call, ctxFor, fileOf, newProfile } from '../restore/helpers';

afterEach(() => {
  closeCollectionDb();
});

describe.runIf(process.env.RECALL_DS06 === '1')('TC-187 DS-06', () => {
  it(
    'has 100k notes, 200k cards and 2M revlog, restores and passes the integrity check',
    async () => {
      const { bytes, manifest } = await datasetBytes(DS06);
      expect(manifest.counts).toMatchObject({ notes: 100_000, cards: 200_000, revlog: 2_000_000 });
      const profile = await newProfile();
      const report = await call<{ counts: Record<string, number> }>(
        'import.run',
        { kind: 'backup', file: fileOf(bytes) },
        ctxFor(profile.services),
      );
      expect(report.counts).toMatchObject({ notes: 100_000, cards: 200_000, revlog: 2_000_000 });
    },
    60 * 60_000,
  );
});
