// Writes the DS-02 and DS-06 backups (spec §14.2). Run:
//   npm run gen:ds02                       → tests/fixtures/ds02/ds02.recall (+ ds02.expected.json)
//   npm run gen:ds06 -- --out <file>       → DS-06 (default: <tmp>/recall-ds06.recall; never commit)
import { closeSync, openSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DS02, DS06, GENERATOR_VERSION, DEFAULT_SEED, datasetBytes, dataset, writeDataset } from './collection';

const DS02_DIR = 'tests/fixtures/ds02';

function option(name: string): string | undefined {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
}

async function ds02(): Promise<void> {
  const { bytes, manifest } = await datasetBytes(DS02);
  writeFileSync(`${DS02_DIR}/ds02.recall`, bytes);
  const expected = {
    file: 'ds02.recall',
    generator: 'tools/gen-collections',
    generatorVersion: GENERATOR_VERSION,
    seed: DEFAULT_SEED,
    counts: manifest.counts,
    files: manifest.files,
  };
  writeFileSync(`${DS02_DIR}/ds02.expected.json`, `${JSON.stringify(expected, null, 2)}\n`);
  console.log(`${DS02_DIR}/ds02.recall: ${String(bytes.length)} bytes`, manifest.counts);
}

async function ds06(): Promise<void> {
  const out = option('--out') ?? join(tmpdir(), 'recall-ds06.recall');
  const fd = openSync(out, 'w');
  let size = 0;
  try {
    const manifest = await writeDataset(DS06, (chunk) => {
      writeSync(fd, chunk);
      size += chunk.length;
    });
    console.log(`${out}: ${String(size)} bytes`, manifest.counts);
  } finally {
    closeSync(fd);
  }
}

export async function main(): Promise<void> {
  const which = process.argv[2];
  if (which === 'ds02') return ds02();
  if (which === 'ds06') return ds06();
  console.error('usage: run.mjs ds02 | ds06 [--out file]');
  console.error('counts:', { ds02: dataset(DS02).counts, ds06: { notes: DS06.notes, revlog: DS06.revlog } });
  process.exitCode = 2;
}
