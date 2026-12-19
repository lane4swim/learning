// State of the backups screen (SCR-014): the local backups and the reminder status, creating,
// downloading and restoring a backup, and the Maintenance checks with their reports. Values are
// replaced, never mutated.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { toRecallError } from '../../../shared/errors';
import type { Progress } from '../../../shared/rpc';
import type { DeliveryOutcome } from '../../files/deliver';
import type { RpcClient } from '../../state/rpcClient';
import type { BackupStatus } from '../../../worker/services/autoBackup';
import type { CheckReport, MediaCheckResult } from '../../../worker/services/check';
import type { RestoreReport } from '../../../worker/services/io/backup/restore';
import type { BackupMeta } from '../../../worker/store/backups';

export type Deliver = (blob: Blob, fileName: string) => Promise<DeliveryOutcome>;

/** The long operation in progress, if any; one at a time. */
export type Running =
  | { name: 'idle' }
  | { name: 'create' | 'download' | 'media' | 'delete' }
  | { name: 'restore' | 'check'; progress: Progress | null };

export type LoadState = 'loading' | 'ready' | 'error';

export interface BackupsStore {
  readonly load: ReadonlySignal<LoadState>;
  readonly backups: ReadonlySignal<readonly BackupMeta[]>;
  readonly status: ReadonlySignal<BackupStatus | null>;
  readonly running: ReadonlySignal<Running>;
  readonly checkReport: ReadonlySignal<CheckReport | null>;
  readonly mediaReport: ReadonlySignal<MediaCheckResult | null>;
  refresh(): Promise<void>;
  create(includeMedia: boolean): Promise<BackupMeta | null>;
  download(file: string): Promise<void>;
  restore(file: string): Promise<RestoreReport | null>;
  checkCollection(): Promise<void>;
  checkMedia(): Promise<void>;
  /** Deletes the unused files of the last media report; returns the number deleted. */
  deleteUnused(): Promise<number>;
  /** Cancels a restore or a collection check. */
  cancel(): void;
  dismissReports(): void;
}

export function createBackupsStore(rpc: RpcClient, deliver: Deliver): BackupsStore {
  const load = signal<LoadState>('loading');
  const backups = signal<readonly BackupMeta[]>([]);
  const status = signal<BackupStatus | null>(null);
  const running = signal<Running>({ name: 'idle' });
  const checkReport = signal<CheckReport | null>(null);
  const mediaReport = signal<MediaCheckResult | null>(null);
  let controller: AbortController | null = null;
  let generation = 0;

  async function refresh(): Promise<void> {
    const own = (generation += 1);
    try {
      const [list, current] = await Promise.all([
        rpc.call<BackupMeta[]>('backup.list'),
        rpc.call<BackupStatus>('backup.status'),
      ]);
      if (own !== generation) return;
      backups.value = list;
      status.value = current;
      load.value = 'ready';
    } catch (error) {
      if (own === generation) load.value = 'error';
      throw toRecallError(error);
    }
  }

  /** Runs `task` as the one operation in progress; null when another runs or it was cancelled. */
  async function exclusive<T>(state: Running, task: (signal: AbortSignal) => Promise<T>): Promise<T | null> {
    if (running.value.name !== 'idle') return null;
    const own = new AbortController();
    controller = own;
    running.value = state;
    try {
      return await task(own.signal);
    } catch (error) {
      const coded = toRecallError(error);
      if (coded.code === 'CANCELLED') return null;
      throw coded;
    } finally {
      if (controller === own) controller = null;
      running.value = { name: 'idle' };
    }
  }

  return {
    load: computed(() => load.value),
    backups: computed(() => backups.value),
    status: computed(() => status.value),
    running: computed(() => running.value),
    checkReport: computed(() => checkReport.value),
    mediaReport: computed(() => mediaReport.value),
    refresh,

    async create(includeMedia) {
      const created = await exclusive({ name: 'create' }, () =>
        rpc.call<BackupMeta>('backup.create', { includeMedia }),
      );
      if (created) await refresh();
      return created;
    },

    async download(file) {
      await exclusive({ name: 'download' }, async () => {
        const result = await rpc.call<{ blob: Blob; fileName: string }>('backup.download', { file });
        const outcome = await deliver(result.blob, result.fileName);
        // backup.download already counts the file as saved; a cancelled save does not.
        if (outcome !== 'cancelled') await rpc.call('backup.markSaved');
      });
      await refresh();
    },

    async restore(file) {
      const report = await exclusive({ name: 'restore', progress: null }, (abort) =>
        rpc.call<RestoreReport>(
          'backup.restore',
          { file },
          {
            signal: abort,
            onProgress: (progress) => {
              running.value = { name: 'restore', progress };
            },
          },
        ),
      );
      await refresh();
      return report;
    },

    async checkCollection() {
      const report = await exclusive({ name: 'check', progress: null }, (abort) =>
        rpc.call<CheckReport>(
          'collection.check',
          {},
          {
            signal: abort,
            onProgress: (progress) => {
              running.value = { name: 'check', progress };
            },
          },
        ),
      );
      if (report) checkReport.value = report;
      await refresh();
    },

    async checkMedia() {
      const report = await exclusive({ name: 'media' }, () => rpc.call<MediaCheckResult>('media.check', {}));
      if (report) mediaReport.value = report;
    },

    async deleteUnused() {
      const names = mediaReport.value?.unused ?? [];
      if (names.length === 0) return 0;
      const result = await exclusive({ name: 'delete' }, () =>
        rpc.call<{ deleted: number }>('media.deleteUnused', { names: [...names] }),
      );
      if (!result) return 0;
      const report = await rpc.call<MediaCheckResult>('media.check', {});
      mediaReport.value = report;
      await refresh();
      return result.deleted;
    },

    cancel() {
      controller?.abort();
    },

    dismissReports() {
      checkReport.value = null;
      mediaReport.value = null;
    },
  };
}
