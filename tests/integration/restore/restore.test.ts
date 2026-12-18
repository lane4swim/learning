// Backup validation and atomic restore (plan IU-016): TC-049, TC-051, TC-052, TC-091, TC-041 and
// TC-180 under fake-indexeddb. TC-053 (tab killed) is tests/e2e/restore.spec.ts.
/// <reference types="node" />
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import type { Card, Deck, Note, Notetype, RevlogEntry } from '../../../src/domain/model/types';
import { closeCollectionDb, deriveFields } from '../../../src/worker/services/collection';
import { addMedia } from '../../../src/worker/services/media';
import { rebuildStats } from '../../../src/worker/services/statsRebuild';
import { readPointer } from '../../../src/worker/store/pointer';
import { createReader, createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';
import { MALICIOUS, backupBytes, entriesOf, manifestOf, rezip } from '../../fixtures/malicious/backup/build';
import { call, collectionDb, ctxFor, databaseNames, dump, fileOf, newProfile, state, type Profile } from './helpers';

afterEach(() => {
  closeCollectionDb();
});

interface RestoreReport {
  kind: 'backup';
  database: string;
  counts: { notes: number; cards: number; revlog: number; media: number };
  warnings: Array<{ code: string; name?: string }>;
}

interface InspectResult {
  kind: 'backup';
  manifest: { createdAt: string; app: { version: string }; includesMedia: boolean };
  counts: { notes: number; cards: number; revlog: number; media: number };
  warnings: unknown[];
}

const N = 2100; // more than one chunk of 2 000 records

/** A source collection with every kind of record, unknown fields and FSRS states. */
async function seedSource({ services }: Profile): Promise<void> {
  const db = await collectionDb(services);
  const reader = createReader(db);
  const notetypes: Notetype[] = await reader.getAll('notetypes');
  const basic = notetypes.find((t) => t.name === 'Basic');
  if (!basic) throw new Error('Basic missing');
  const decks: Deck[] = [
    { ...((await reader.get('decks', 1)) as Deck), extra: { futureDeckField: [1, 2] } },
    {
      id: 1_700_000_000_002,
      name: 'Lang',
      nameKey: 'lang',
      mod: 1_700_000_000,
      dyn: 0,
      conf: 1,
      desc: '<b>desc</b>',
      collapsed: true,
      browserCollapsed: false,
      extendNew: 0,
      extendRev: 0,
    },
  ];
  const notes: Note[] = [];
  const cards: Card[] = [];
  const revlog: RevlogEntry[] = [];
  for (let i = 0; i < N; i += 1) {
    const id = 1_700_000_100_000 + i;
    const fields = [`front ${String(i)} <b>x</b>`, `back ${String(i)}`];
    notes.push({
      id,
      guid: `guid${String(i)}`,
      mid: basic.id,
      mod: 1_700_000_100 + i,
      tags: i % 3 === 0 ? ['t1', 'leech'] : [],
      fields,
      ...(await deriveFields(fields, basic)),
      ...(i === 5 ? { extra: { futureNoteField: { nested: true } } } : {}),
    });
    const card: Card = {
      id: 1_700_000_200_000 + i,
      nid: id,
      did: i % 2 === 0 ? 1 : 1_700_000_000_002,
      ord: 0,
      mod: 1_700_000_200,
      type: 2,
      queue: 2,
      due: 30 + (i % 7),
      ivl: 10,
      factor: 2500,
      reps: 3,
      lapses: i % 4,
      left: 0,
      odue: 0,
      odid: 0,
      flags: i % 5,
    };
    if (i % 10 === 0) card.fsrs = { s: 3.25 + i / 1000, d: 5.5, dr: 0.9, lrt: 1_700_000_000 };
    if (i === 7) card.extra = { futureCardField: 'kept' };
    cards.push(card);
    revlog.push(
      { id: 1_700_000_300_000 + 2 * i, cid: card.id, ease: 3, ivl: 1, lastIvl: 0, factor: 2500, time: 4000, type: 0 },
      { id: 1_700_000_300_001 + 2 * i, cid: card.id, ease: 4, ivl: 10, lastIvl: 1, factor: 2500, time: 2000, type: 1 },
    );
  }
  const config = (await reader.get('meta', 'config')) as { key: 'config'; value: Record<string, unknown> };
  await runCommand(db, ['decks', 'notes', 'cards', 'revlog', 'meta'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    for (const d of decks) await repo.put('decks', d);
    for (const n of notes) await repo.put('notes', n);
    for (const c of cards) await repo.put('cards', c);
    for (const r of revlog) await repo.put('revlog', r);
    await repo.put('meta', { key: 'config', value: { ...config.value, extra: { futureConfig: 'x' } } });
  });
  await addMedia(services, 'dog.png', Uint8Array.from([137, 80, 78, 71, 1, 2, 3]));
  await addMedia(
    services,
    'sound.mp3',
    Uint8Array.from({ length: 3000 }, (_, i) => i % 251),
  );
  await addMedia(
    services,
    'shape.svg',
    new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>'),
  );
  await rebuildStats(ctxFor(services));
}

async function exportBackup(profile: Profile): Promise<Uint8Array> {
  const result = await call<{ blob: Blob }>('export.run', { kind: 'backup' }, ctxFor(profile.services));
  return new Uint8Array(await result.blob.arrayBuffer());
}

function restore(profile: Profile, bytes: Uint8Array, options: Parameters<typeof ctxFor>[1] = {}) {
  return call<RestoreReport>('import.run', { kind: 'backup', file: fileOf(bytes) }, ctxFor(profile.services, options));
}

function inspect(profile: Profile, bytes: Uint8Array) {
  return call<InspectResult>('import.inspect', { file: fileOf(bytes) }, ctxFor(profile.services));
}

const DATA_STORES = ['meta', 'decks', 'presets', 'notetypes', 'notes', 'cards', 'revlog', 'dailyStats', 'media'];
// Media `mtime` is not part of the backup format (§8.5); a restore stamps the restore time.
const sameData = (records: Record<string, unknown[]>) =>
  Object.fromEntries(
    DATA_STORES.map((s) => [
      s,
      s === 'media' ? records[s]?.map((m) => ({ ...(m as object), mtime: 'any' })) : records[s],
    ]),
  );

describe('TC-049 backup → restore on an empty profile', () => {
  it('restores deep-equal records, identical media and rebuilt derived data', { timeout: 60_000 }, async () => {
    const source = await newProfile(1_700_000_000_000);
    await seedSource(source);
    closeCollectionDb();
    const expected = sameData(await dump(source.services.activeDatabase ?? ''));
    const bytes = await exportBackup(source);

    const target = await newProfile();
    const before = target.services.activeDatabase;
    const progress: Array<{ phase: string; done: number; total: number }> = [];
    const report = await restore(target, bytes, { progress });

    expect(report).toMatchObject({
      kind: 'backup',
      counts: { notes: N, cards: N, revlog: 2 * N, media: 3 },
      warnings: [],
    });
    expect(report.database).toMatch(/^recall-\d+$/);
    expect(report.database).not.toBe(before);
    expect(target.services.activeDatabase).toBe(report.database);
    expect((await readPointer())?.db).toBe(report.database);
    expect(await databaseNames()).toEqual(['recall-meta', report.database].sort());

    closeCollectionDb();
    const restored = await dump(report.database);
    expect(sameData(restored)).toEqual(expected);
    expect(restored.undo).toEqual([]);
    expect(new Set(progress.map((p) => p.phase))).toEqual(new Set(['restore.validate', 'restore.write']));
    const last = progress.at(-1);
    expect(last?.done).toBe(last?.total);
  });
});

describe('TC-051 DS-01 fixtures', () => {
  it('restores tests/fixtures/backup/v1/basic.recall and passes the integrity check', async () => {
    const bytes = new Uint8Array(readFileSync(new URL('../../fixtures/backup/v1/basic.recall', import.meta.url)));
    const expected = JSON.parse(
      readFileSync(new URL('../../fixtures/backup/v1/basic.expected.json', import.meta.url), 'utf8'),
    ) as { counts: RestoreReport['counts'] };
    const target = await newProfile();
    const inspected = await inspect(target, bytes);
    expect(inspected).toMatchObject({ kind: 'backup', counts: expected.counts, manifest: { includesMedia: true } });
    const report = await restore(target, bytes);
    expect(report.counts).toEqual(expected.counts);
    closeCollectionDb();
    const restored = await dump(report.database);
    expect(restored.notes).toHaveLength(3);
    // Derived fields are rebuilt (BR-052, BR-061, BR-070), unknown fields are kept (BR-063).
    expect(restored.notes?.[0]).toMatchObject({ sfld: 'Hund' });
    expect((restored.notes?.[0] as { searchText: string }).searchText).toContain('hund');
    expect(restored.notes?.[1]).toMatchObject({ extra: { futureField: { kept: true } } });
    expect(restored.dailyStats?.length).toBeGreaterThan(0);
  });
});

describe('TC-052 / TC-091 malformed and malicious backups (DS-05)', () => {
  it.each(MALICIOUS)('$name → $code ($reason), collection unchanged', async (bad) => {
    const target = await newProfile();
    const bytes = await bad.build();
    const before = await state(target.services);

    const ran = await restore(target, bytes).catch((e: unknown) => e);
    expect(ran).toMatchObject({ code: bad.code, details: { reason: bad.reason } });
    expect(await state(target.services)).toEqual(before);

    const inspected = await inspect(target, bytes).catch((e: unknown) => e);
    if (bad.atInspect) expect(inspected).toMatchObject({ code: bad.code, details: { reason: bad.reason } });
    else expect(inspected).toMatchObject({ kind: 'backup' });
    expect(await state(target.services)).toEqual(before);
  });

  it('rejects more entries than allowed and lines longer than allowed', async () => {
    const { checkEntryCount, LIMITS } = await import('../../../src/domain/backup/validate');
    expect(LIMITS).toMatchObject({ maxTotalBytes: 4 * 1024 ** 3, maxLineBytes: 16 * 1024 ** 2 });
    expect(() => {
      checkEntryCount(LIMITS.maxEntries + 1);
    }).toThrow(expect.objectContaining({ reason: 'tooManyEntries' }));

    const target = await newProfile();
    const e = entriesOf(await backupBytes());
    const long = `{"id":1,"pad":"${'x'.repeat(17 * 1024 * 1024)}"}\n`;
    e['revlog.jsonl'] = new TextEncoder().encode(long);
    const before = await state(target.services);
    await expect(restore(target, rezip(e, { relist: true }))).rejects.toMatchObject({
      code: 'IMPORT_CORRUPT',
      details: { reason: 'lineTooLong' },
    });
    expect(await state(target.services)).toEqual(before);
  });
});

describe('TC-041 FSRS states and unknown fields (BR-063)', () => {
  it('keep their values through backup and restore', async () => {
    const source = await newProfile(1_700_000_000_000);
    const db = await collectionDb(source.services);
    const deck = (await createReader(db).get('decks', 1)) as Deck;
    const card: Card = {
      id: 1_700_000_200_001,
      nid: 1_700_000_100_001,
      did: 1,
      ord: 0,
      mod: 1,
      type: 2,
      queue: 2,
      due: 3,
      ivl: 4,
      factor: 2500,
      reps: 1,
      lapses: 0,
      left: 0,
      odue: 0,
      odid: 0,
      flags: 0,
      fsrs: { s: 12.345678, d: 7.0001, dr: 0.87, lrt: 1_699_999_999 },
      extra: { unknownTop: { deep: [1, 'two', null] } },
    };
    const notetypes: Notetype[] = await createReader(db).getAll('notetypes');
    const mid = notetypes[0]?.id ?? 0;
    const fields = ['a', 'b'];
    const note: Note = {
      id: card.nid,
      guid: 'g',
      mid,
      mod: 1,
      tags: [],
      fields,
      ...(await deriveFields(fields, notetypes[0] as Notetype)),
      extra: { futureNote: 1 },
    };
    await runCommand(db, ['cards', 'notes', 'decks'], source.services.lock, async (tx) => {
      const repo = createRepo(tx);
      await repo.put('cards', card);
      await repo.put('notes', note);
      await repo.put('decks', { ...deck, extra: { futureDeck: true } });
    });
    const bytes = await exportBackup(source);
    const target = await newProfile();
    const report = await restore(target, bytes);
    const reader = createReader(await collectionDb(target.services));
    expect(report.database).toBe(target.services.activeDatabase);
    expect(await reader.get('cards', card.id)).toEqual(card);
    expect(await reader.get('notes', note.id)).toEqual(note);
    expect(((await reader.get('decks', 1)) as Deck).extra).toEqual({ futureDeck: true });
  });
});

describe('TC-180 version, quota and cancel', () => {
  it('refuses a newer formatVersion with BACKUP_VERSION_UNSUPPORTED', async () => {
    const target = await newProfile();
    const e = entriesOf(await backupBytes());
    const bytes = rezip(e, { manifest: { ...manifestOf(e), formatVersion: 7 } });
    const before = await state(target.services);
    await expect(inspect(target, bytes)).rejects.toMatchObject({ code: 'BACKUP_VERSION_UNSUPPORTED' });
    await expect(restore(target, bytes)).rejects.toMatchObject({ code: 'BACKUP_VERSION_UNSUPPORTED' });
    expect(await state(target.services)).toEqual(before);
  });

  it('gives STORAGE_QUOTA before writing when the quota is too small', async () => {
    const target = await newProfile();
    target.storage.quota = 1000;
    target.storage.usage = 900;
    const before = await state(target.services);
    await expect(restore(target, await backupBytes())).rejects.toMatchObject({ code: 'STORAGE_QUOTA' });
    expect(await state(target.services)).toEqual(before);
  });

  it.each([1, 3, 8, 12])('cancel at check %i leaves everything unchanged (TC-046)', async (at) => {
    const target = await newProfile();
    const before = await state(target.services);
    await expect(restore(target, await backupBytes(), { cancelAt: at })).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(await state(target.services)).toEqual(before);
  });

  it('a restore without cancel needs fewer than the checks above would allow', async () => {
    // Guards the cancel cases: the fixture restore passes at least 12 cancel checks.
    const target = await newProfile();
    let checks = 0;
    const ctx = ctxFor(target.services);
    const counting = { ...ctx, throwIfCancelled: () => (checks += 1) };
    await call('import.run', { kind: 'backup', file: fileOf(await backupBytes()) }, counting);
    expect(checks).toBeGreaterThanOrEqual(12);
  });
});
