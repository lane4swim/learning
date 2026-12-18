// Writes the DS-01 backup fixture of format version 1: tests/fixtures/backup/v1/basic.recall and
// its expectation file. Run: npm run gen:backup-fixture.
import { writeFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { generateFixture } from './fixture';

const DIR = 'tests/fixtures/backup/v1';

export async function main(): Promise<void> {
  const { bytes, manifest } = await generateFixture();
  writeFileSync(`${DIR}/basic.recall`, bytes);
  const expected = {
    file: 'basic.recall',
    formatVersion: manifest.formatVersion,
    counts: manifest.counts,
    entries: Object.keys(unzipSync(bytes)),
    files: manifest.files,
  };
  writeFileSync(`${DIR}/basic.expected.json`, `${JSON.stringify(expected, null, 2)}\n`);
  console.log(`${DIR}/basic.recall: ${String(bytes.length)} bytes, ${String(expected.entries.length)} entries`);
}
