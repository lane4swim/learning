// TC-178: the committed format-v1 fixture (tests/fixtures/backup/v1/, DS-01) is reproduced by the
// generator and matches its expectation file. ZIP headers carry local-time timestamps, so the
// comparison is per entry (names, order, bytes), not of the whole file. Plan IU-012.
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import expected from '../../../tests/fixtures/backup/v1/basic.expected.json';
import { generateFixture } from '../../../tools/gen-backup-fixture/fixture';

const committedBytes = (): Uint8Array =>
  new Uint8Array(readFileSync(new URL('../../../tests/fixtures/backup/v1/basic.recall', import.meta.url)));

describe('TC-178 DS-01 backup fixture v1', () => {
  it('the generator reproduces the committed fixture entry by entry', async () => {
    const committed = unzipSync(committedBytes());
    const generated = unzipSync((await generateFixture()).bytes);
    expect(Object.keys(generated)).toEqual(Object.keys(committed));
    for (const [name, bytes] of Object.entries(generated)) expect(bytes, name).toEqual(committed[name]);
  });

  it('the fixture matches its expectation file', async () => {
    const { manifest } = await generateFixture();
    expect(expected).toEqual({
      file: 'basic.recall',
      formatVersion: manifest.formatVersion,
      counts: manifest.counts,
      entries: Object.keys(unzipSync(committedBytes())),
      files: manifest.files,
    });
  });
});
