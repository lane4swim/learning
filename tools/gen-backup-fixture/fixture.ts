// DS-01 backup fixture for format version 1 (§14.2, NFR-COMP-005): a small, deterministic
// collection written with the real writer. TC-178 imports generateFixture directly; main.ts
// writes tests/fixtures/backup/v1/. Keep this file free of Node APIs (it is also imported by tests
// that run under the app's TypeScript settings).
import type { Manifest } from '../../src/domain/backup/format';
import {
  memorySource,
  sha256Hasher,
  writeBackup,
  type BackupData,
  type WriteBackupOptions,
} from '../../src/domain/backup/write';
import { stockCollection } from '../../src/domain/model/stock';
import type { Card, Note, RevlogEntry } from '../../src/domain/model/types';

/** 2026-12-18 09:30 UTC. */
const NOW = Date.UTC(2026, 11, 18, 9, 30);
const NOTETYPE_IDS = [1_766_050_000_001, 1_766_050_000_002, 1_766_050_000_003, 1_766_050_000_004, 1_766_050_000_005];

export const FIXTURE_OPTIONS: WriteBackupOptions = {
  includeMedia: true,
  nowMs: NOW,
  app: { version: '0.0.0', commit: 'fixture' },
};

const stock = stockCollection({ nowMs: NOW, timezoneOffset: -60, notetypeIds: NOTETYPE_IDS });
const basic = stock.notetypes.find((n) => n.type === 0)?.id ?? 0;
const cloze = stock.notetypes.find((n) => n.type === 1)?.id ?? 0;

const notes: Note[] = [
  {
    id: 1_766_050_100_001,
    guid: 'f1xTure#01',
    mid: basic,
    mod: 1_766_050_100,
    tags: ['fixture', 'basic'],
    fields: ['<b>Hund</b>', 'dog <img src="dog.png">'],
    sfld: 'Hund',
    csum: 2_000_000_001,
    searchText: 'hund\u001fdog dog.png',
  },
  {
    id: 1_766_050_100_002,
    guid: 'f1xTure#02',
    mid: cloze,
    mod: 1_766_050_101,
    tags: [],
    fields: ['{{c1::Berlin}} ist die Hauptstadt [sound:berlin.mp3]', ''],
    sfld: 'Berlin ist die Hauptstadt',
    csum: 2_000_000_002,
    searchText: 'berlin ist die hauptstadt\u001f',
    // A field a later version might add (BR-063): kept in extra, written at the top level.
    extra: { futureField: { kept: true } },
  },
  {
    id: 1_766_050_100_003,
    guid: 'f1xTure#03',
    mid: basic,
    mod: 1_766_050_102,
    tags: ['unicode'],
    fields: ['caf\u00e9 \u2615 \u{1f600}', 'line1<br>line2 "quoted" \\ backslash'],
    sfld: 'caf\u00e9 \u2615 \u{1f600}',
    csum: 2_000_000_003,
    searchText: 'caf\u00e9 \u2615 \u{1f600}\u001fline1 line2 "quoted" \\ backslash',
  },
];

const card = (id: number, nid: number, ord: number, fields: Partial<Card>): Card => ({
  id,
  nid,
  did: 1,
  ord,
  mod: 1_766_050_200,
  type: 0,
  queue: 0,
  due: 1,
  ivl: 0,
  factor: 0,
  reps: 0,
  lapses: 0,
  left: 0,
  odue: 0,
  odid: 0,
  flags: 0,
  ...fields,
});

const cards: Card[] = [
  card(1_766_050_200_001, notes[0]?.id ?? 0, 0, { type: 2, queue: 2, due: 3, ivl: 12, factor: 2500, reps: 4 }),
  card(1_766_050_200_002, notes[0]?.id ?? 0, 1, { due: 2 }),
  card(1_766_050_200_003, notes[1]?.id ?? 0, 0, {
    type: 2,
    queue: 2,
    due: 5,
    ivl: 7,
    factor: 2300,
    reps: 6,
    lapses: 1,
    flags: 3,
    fsrs: { s: 7.25, d: 6.5, dr: 0.9, lrt: 1_766_000_000 },
  }),
  card(1_766_050_200_004, notes[2]?.id ?? 0, 0, { type: 1, queue: 1, due: 1_766_053_000, left: 2, reps: 1 }),
];

const revlog: RevlogEntry[] = [
  { id: 1_766_000_000_000, cid: 1_766_050_200_001, ease: 3, ivl: -600, lastIvl: 0, factor: 2500, time: 6000, type: 0 },
  { id: 1_766_000_700_000, cid: 1_766_050_200_001, ease: 3, ivl: 1, lastIvl: -600, factor: 2500, time: 4000, type: 0 },
  { id: 1_766_100_000_000, cid: 1_766_050_200_001, ease: 4, ivl: 12, lastIvl: 1, factor: 2500, time: 3000, type: 1 },
  { id: 1_766_100_100_000, cid: 1_766_050_200_003, ease: 1, ivl: -600, lastIvl: 7, factor: 2300, time: 9000, type: 2 },
  { id: 1_766_100_200_000, cid: 1_766_050_200_003, ease: 0, ivl: 5, lastIvl: 7, factor: 2300, time: 0, type: 4 },
];

const PNG_1X1 = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);

export const FIXTURE_DATA: BackupData = {
  config: stock.config,
  settings: stock.settings,
  collectionId: '6b0c1f2e-3d4a-4b5c-8d6e-7f8091a2b3c4',
  decks: stock.decks,
  presets: stock.presets,
  notetypes: stock.notetypes,
  notes,
  cards,
  revlog,
  media: [
    { name: 'berlin.mp3', bytes: Uint8Array.from({ length: 64 }, (_, i) => (i * 37) % 256) },
    { name: 'dog.png', bytes: PNG_1X1 },
  ],
};

/** Writes the fixture; the bytes are the .recall file. */
export async function generateFixture(): Promise<{ bytes: Uint8Array; manifest: Manifest }> {
  const chunks: Uint8Array[] = [];
  const manifest = await writeBackup(memorySource(FIXTURE_DATA, 2), FIXTURE_OPTIONS, {
    createHasher: sha256Hasher((data) => crypto.subtle.digest('SHA-256', data)),
    write: (chunk) => chunks.push(chunk),
  });
  const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return { bytes, manifest };
}
