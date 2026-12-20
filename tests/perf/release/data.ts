// Release perf data (TC-080…TC-082, plan IU-050): DS-06 and the NFR-PERF-004/006 subset as backup
// files, and the 30k-row CSV, written once per machine to the OS temp directory (never committed).
// The generator is the one of IU-015, so the same seed gives the same files.
/// <reference types="node" />
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, openSync, renameSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { streamingSha256 } from '../../../src/domain/backup/sha256';
import { writeBackup, type BackupMediaFile, type BackupSource } from '../../../src/domain/backup/write';
import { DS06, WRITE_OPTIONS, dataset, type DatasetSpec } from '../../../tools/gen-collections/collection';

/** NFR-PERF-004/006: 25 000 "Basic (and reversed card)" notes = 50 000 cards, 500 000 revlog. */
export const RESTORE_SPEC: DatasetSpec = { ...DS06, name: 'ds06-50k', notes: 25_000, revlog: 500_000 };

/** Media for the NFR-PERF-006 backup (spec: 500 MB); RECALL_PERF_MEDIA_MB=0 leaves it out. */
export const MEDIA_MB = Number(process.env.RECALL_PERF_MEDIA_MB ?? 500);
const FILE_MB = 1;

export const CSV_ROWS = 30_000;

function withMedia(source: BackupSource, megabytes: number): BackupSource {
  const files = Math.ceil(megabytes / FILE_MB);
  return {
    ...source,
    async *media() {
      const chunk: BackupMediaFile[] = [];
      for (let i = 0; i < files; i += 1) {
        chunk.push({
          name: `perf-${String(i).padStart(4, '0')}.bin`,
          // Random bytes: the writer cannot compress them, so the file is as large as stated.
          async *read() {
            for (let left = FILE_MB * 1024 * 1024; left > 0; left -= 65_536)
              yield await Promise.resolve(new Uint8Array(randomBytes(Math.min(65_536, left))));
          },
        });
        if (chunk.length === 50) yield await Promise.resolve(chunk.splice(0));
      }
      if (chunk.length > 0) yield chunk;
    },
  };
}

async function writeFile(path: string, source: BackupSource): Promise<string> {
  if (existsSync(path)) return path;
  const partial = `${path}.partial`;
  const fd = openSync(partial, 'w');
  try {
    await writeBackup(source, WRITE_OPTIONS, { createHasher: streamingSha256, write: (c) => void writeSync(fd, c) });
  } finally {
    closeSync(fd);
  }
  renameSync(partial, path);
  return path;
}

/** The DS-06 backup (100k notes, 200k cards, 2M revlog, no media): about 40 MB. */
export function ds06File(): Promise<string> {
  return writeFile(join(tmpdir(), 'recall-perf-ds06.recall'), dataset(DS06).source);
}

/** The 50k-card / 500k-revlog backup, with MEDIA_MB of media when asked. */
export function restoreFile(media = 0): Promise<string> {
  const { source } = dataset(RESTORE_SPEC);
  return writeFile(
    join(tmpdir(), `recall-perf-50k-media${String(media)}.recall`),
    media > 0 ? withMedia(source, media) : source,
  );
}

/** A Basic CSV file with CSV_ROWS rows into the deck "CSV perf". */
export function csvFile(): string {
  const path = join(tmpdir(), `recall-perf-${String(CSV_ROWS)}.csv`);
  if (existsSync(path)) return path;
  const lines = ['#separator:comma', '#html:false', '#notetype:Basic', '#deck:CSV perf'];
  for (let i = 0; i < CSV_ROWS; i += 1) lines.push(`Wort ${String(i)},word number ${String(i)}`);
  writeFileSync(path, `${lines.join('\n')}\n`);
  return path;
}

export function megabytes(path: string): number {
  return Math.round(statSync(path).size / 1e5) / 10;
}
