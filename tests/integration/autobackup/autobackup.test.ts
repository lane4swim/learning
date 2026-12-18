// Automatic backups (plan IU-014, FR-117, FR-118, WF-05, API-023) under fake-indexeddb:
// TC-181 triggers and media rule, TC-183 backup.list/restore/download, TC-184 a failing backup
// never fails the command that triggered it. Retention itself is TC-182 (src/domain/backup).
/// <reference types="node" />
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RecallError } from '../../../src/shared/errors';
import type { WorkerToMain } from '../../../src/shared/rpc';
import { createDispatcher } from '../../../src/worker/rpc/dispatcher';
import { methods as backupMethods } from '../../../src/worker/rpc/methods/backup';
import { methods as ioMethods } from '../../../src/worker/rpc/methods/io';
import type { MethodTable, WorkerServices } from '../../../src/worker/rpc/types';
import {
  backupBeforeDestructive,
  preUpgradeBackup,
  resetAutoBackup,
  setAutoBackupEnv,
  type AutoBackupEnv,
} from '../../../src/worker/services/autoBackup';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { backupsStore, type BackupMeta } from '../../../src/worker/store/backups';
import { preUpgradeHooks } from '../../../src/worker/store/migrations/hooks';
import { readPointer } from '../../../src/worker/store/pointer';
import { call as ioCall, ctxFor, fileOf, newProfile, type Profile } from '../restore/helpers';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const START = Date.UTC(2026, 11, 18, 9, 0);
const FIXTURE = readFileSync('tests/fixtures/backup/v1/basic.recall');

let clock = START;
let profile: Profile;
let restoreEnv: () => void;

function useEnv(extra: Partial<AutoBackupEnv> = {}): void {
  restoreEnv();
  restoreEnv = setAutoBackupEnv({ now: () => clock, timezoneOffset: () => 0, log: () => undefined, ...extra });
}

beforeEach(async () => {
  clock = START;
  profile = await newProfile(START);
  resetAutoBackup();
  restoreEnv = setAutoBackupEnv({ now: () => clock, timezoneOffset: () => 0, log: () => undefined });
});
afterEach(() => {
  restoreEnv();
  closeCollectionDb();
});

function backup<T>(method: string, params: unknown = {}, services: WorkerServices = profile.services): Promise<T> {
  const fn = backupMethods[method];
  if (!fn) return Promise.reject(new Error(`${method} is not registered`));
  return Promise.resolve().then(() => fn(params, ctxFor(services)) as T);
}

const list = () => backup<BackupMeta[]>('backup.list');

interface Status {
  lastBackup: BackupMeta | null;
  lastError: { code: string; kind: string; at: number } | null;
  lastSaved: number | null;
  reminderDue: boolean;
}

async function contents(file: string): Promise<{ counts: unknown; includesMedia: boolean }> {
  const { blob } = await backup<{ blob: Blob }>('backup.download', { file });
  const inspected = await ioCall<{ counts: unknown; manifest: { includesMedia: boolean } }>(
    'import.inspect',
    { file: new File([blob], file) },
    ctxFor(profile.services),
  );
  return { counts: inspected.counts, includesMedia: inspected.manifest.includesMedia };
}

async function restoreFixture(): Promise<void> {
  await ioCall('import.run', { kind: 'backup', file: fileOf(FIXTURE) }, ctxFor(profile.services));
}

/** A dispatcher like the worker's, with a stand-in for any command the user runs. */
function worker(extra: MethodTable = {}) {
  const responses: WorkerToMain[] = [];
  const waiting = new Map<string, (message: WorkerToMain) => void>();
  const dispatcher = createDispatcher({
    methods: { ...ioMethods, ...backupMethods, 'study.answer': () => ({ answered: true }), ...extra },
    services: profile.services,
    post: (message) => {
      responses.push(message);
      if ('id' in message && !('progress' in message)) waiting.get(message.id)?.(message);
    },
  });
  let next = 0;
  const send = (method: string, params: unknown = {}): Promise<WorkerToMain> => {
    next += 1;
    const id = `r${String(next)}`;
    const done = new Promise<WorkerToMain>((resolve) => waiting.set(id, resolve));
    dispatcher.handle({ id, method, params });
    return done;
  };
  /** Resolves once everything queued so far, including after-call work, has run. */
  const settle = () => send('backup.list');
  return { send, settle, responses };
}

describe('TC-181 triggers create backups of the matching kind (FR-117)', () => {
  it('backs up after 30 minutes of activity, counting only gaps of at most 5 minutes', async () => {
    const w = worker();
    for (let minute = 0; minute <= 28; minute += 4) {
      clock = START + minute * MINUTE;
      await w.send('study.answer');
    }
    await w.settle();
    expect(await list()).toEqual([]); // 28 active minutes
    clock = START + 60 * MINUTE; // a 32-minute pause is idle time, not activity
    await w.send('study.answer');
    await w.settle();
    expect(await list()).toEqual([]);
    clock += 2 * MINUTE; // 30 active minutes
    await w.send('study.answer');
    await w.settle();
    const backups = await list();
    expect(backups.map((b) => b.kind)).toEqual(['auto']);
    expect(backups[0]?.created).toBe(START + 62 * MINUTE);
    // At most once every 30 minutes of activity: the counter starts again.
    clock += 4 * MINUTE;
    await w.send('study.answer');
    await w.settle();
    expect(await list()).toHaveLength(1);
  });

  it('does not count failed calls or backup calls as activity, and a read-only tab never backs up', async () => {
    const w = worker({
      'study.fail': () => {
        throw new RecallError('VALIDATION', 'no');
      },
    });
    for (let minute = 0; minute <= 40; minute += 4) {
      clock = START + minute * MINUTE;
      await w.send('study.fail');
      await w.send('backup.status');
    }
    await w.settle();
    expect(await list()).toEqual([]);

    const writer = profile.services.lock as { state: string };
    writer.state = 'read-only';
    for (let minute = 44; minute <= 84; minute += 4) {
      clock = START + minute * MINUTE;
      await w.send('study.answer');
    }
    await w.settle();
    writer.state = 'writer';
    expect(await list()).toEqual([]);
  });

  it('backs up before a restore (kind pre-restore) with the collection as it was', async () => {
    await restoreFixture();
    const backups = await list();
    expect(backups.map((b) => b.kind)).toEqual(['pre-restore']);
    const file = backups[0]?.file ?? '';
    expect((await contents(file)).counts).toEqual({ notes: 0, cards: 0, revlog: 0, media: 0 });
  });

  it('backs up before destructive bulk actions (kind pre-bulk)', async () => {
    await restoreFixture();
    clock += MINUTE;
    await backupBeforeDestructive(ctxFor(profile.services));
    const backups = await list();
    expect(backups.map((b) => b.kind)).toEqual(['pre-bulk', 'pre-restore']);
    expect((await contents(backups[0]?.file ?? '')).counts).toEqual({ notes: 3, cards: 4, revlog: 5, media: 0 });
  });

  it('registers a pre-upgrade hook that backs up the database at its old version (kind pre-upgrade)', async () => {
    expect(preUpgradeHooks()).toContain(preUpgradeBackup);
    await restoreFixture();
    closeCollectionDb();
    const name = (await readPointer())?.db ?? '';
    clock += MINUTE;
    await preUpgradeBackup({ name, fromVersion: 1, toVersion: 2 });
    const backups = await list();
    expect(backups[0]?.kind).toBe('pre-upgrade');
    expect((await contents(backups[0]?.file ?? '')).counts).toEqual({ notes: 3, cards: 4, revlog: 5, media: 0 });
  });

  it('stores backups without media, except at most once a week', async () => {
    await restoreFixture(); // pre-restore: the first backup carries media (none yet)
    const first = await list();
    expect(first[0]?.includesMedia).toBe(true);
    clock += MINUTE;
    await backupBeforeDestructive(ctxFor(profile.services));
    clock += 6 * DAY;
    await backupBeforeDestructive(ctxFor(profile.services));
    clock += DAY;
    await backupBeforeDestructive(ctxFor(profile.services));
    const kinds = (await list()).map((b) => [b.includesMedia, b.size > 0]);
    expect(kinds).toEqual([
      [true, true],
      [false, true],
      [false, true],
      [true, true],
    ]);
    expect((await contents((await list())[0]?.file ?? '')).counts).toEqual({ notes: 3, cards: 4, revlog: 5, media: 2 });
  });

  it('applies the retention policy after each backup', async () => {
    for (let i = 0; i < 25; i += 1) {
      clock = START + i * MINUTE;
      await backupBeforeDestructive(ctxFor(profile.services));
    }
    const backups = await list();
    // All on one day and week: the 20 most recent remain.
    expect(backups).toHaveLength(20);
    expect(backups[0]?.created).toBe(START + 24 * MINUTE);
    expect(backups.at(-1)?.created).toBe(START + 5 * MINUTE);
  });
});

describe('TC-183 backup.create/list/restore/download (API-023)', () => {
  it('backup.create stores a manual backup; list returns metadata, newest first, without blobs', async () => {
    const created = await backup<BackupMeta>('backup.create', { includeMedia: true });
    clock += MINUTE;
    await backupBeforeDestructive(ctxFor(profile.services));
    const backups = await list();
    expect(backups.map((b) => b.kind)).toEqual(['pre-bulk', 'manual']);
    expect(backups[1]).toEqual(created);
    expect(created).toEqual({
      file: 'recall-backup-2026-12-18-0900.recall',
      created: START,
      kind: 'manual',
      size: expect.any(Number) as number,
      includesMedia: true,
    });
    expect(backups.every((b) => !('blob' in b))).toBe(true);
    await expect(backup('backup.create', { includeMedia: 'yes' })).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('gives two backups of the same minute distinct file names', async () => {
    await backupBeforeDestructive(ctxFor(profile.services));
    await backupBeforeDestructive(ctxFor(profile.services));
    expect((await list()).map((b) => b.file)).toEqual([
      'recall-backup-2026-12-18-0900-2.recall',
      'recall-backup-2026-12-18-0900.recall',
    ]);
  });

  it('backup.download returns the stored file and counts as a saved backup file (FR-118)', async () => {
    const created = await backup<BackupMeta>('backup.create');
    clock += 3 * MINUTE;
    const { blob, fileName } = await backup<{ blob: Blob; fileName: string }>('backup.download', {
      file: created.file,
    });
    expect(fileName).toBe(created.file);
    expect(blob.size).toBe(created.size);
    expect(blob.type).toBe('application/zip');
    const status = await backup<Status>('backup.status');
    expect(status.lastSaved).toBe(clock);
    await expect(backup('backup.download', { file: 'missing.recall' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(backup('backup.download', {})).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('backup.restore restores a stored backup through BR-066 and backs up the current collection first', async () => {
    await restoreFixture();
    const before = (await list())[0];
    const pointerBefore = (await readPointer())?.db;
    clock += MINUTE;
    const report = await backup<{ kind: string; counts: unknown; database: string }>('backup.restore', {
      file: before?.file,
    });
    expect(report.counts).toEqual({ notes: 0, cards: 0, revlog: 0, media: 0 });
    expect((await readPointer())?.db).toBe(report.database);
    expect(report.database).not.toBe(pointerBefore);
    const backups = await list();
    expect(backups.map((b) => b.kind)).toEqual(['pre-restore', 'pre-restore']);
    expect((await contents(backups[0]?.file ?? '')).counts).toEqual({ notes: 3, cards: 4, revlog: 5, media: 0 });
    await expect(backup('backup.restore', { file: 'missing.recall' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('backup.markSaved records a saved file; the reminder is due 30 days later (TC-185)', async () => {
    let status = await backup<Status>('backup.status');
    expect(status).toEqual({ lastBackup: null, lastError: null, lastSaved: null, reminderDue: false });
    await backup('backup.markSaved');
    clock += 30 * DAY;
    status = await backup<Status>('backup.status');
    expect(status.lastSaved).toBe(START);
    expect(status.reminderDue).toBe(true);
  });
});

describe('TC-184 a failing backup never fails the triggering command', () => {
  it('records a quota failure in the status; the answer succeeds; the next backup clears it', async () => {
    useEnv({
      store: {
        ...backupsStore,
        put: () => Promise.reject(new DOMException('full', 'QuotaExceededError')),
      },
    });
    const w = worker();
    let last: WorkerToMain | undefined;
    for (let minute = 0; minute <= 32; minute += 4) {
      clock = START + minute * MINUTE;
      last = await w.send('study.answer');
    }
    expect(last).toEqual({ id: expect.any(String) as string, ok: true, result: { answered: true } });
    await w.settle();
    let status = await backup<Status>('backup.status');
    expect(status.lastError).toEqual({ code: 'STORAGE_QUOTA', kind: 'auto', at: START + 32 * MINUTE });
    expect(await list()).toEqual([]);

    // The restore still runs when its pre-restore backup fails.
    await restoreFixture();
    status = await backup<Status>('backup.status');
    expect(status.lastError?.kind).toBe('pre-restore');
    expect((await readPointer())?.db).not.toBe(null);

    useEnv();
    clock += MINUTE;
    await backupBeforeDestructive(ctxFor(profile.services));
    status = await backup<Status>('backup.status');
    expect(status.lastError).toBeNull();
    expect(status.lastBackup?.kind).toBe('pre-bulk');
  });
});
