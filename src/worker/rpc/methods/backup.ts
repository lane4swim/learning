// API-023 backup.create/list/restore/download (FR-117, FR-118), plus backup.status and
// backup.markSaved for the FR-118 reminder. Importing the service registers the automatic-backup
// hooks (activity, pre-restore, pre-upgrade) before startup opens the collection.
import { RecallError } from '../../../shared/errors';
import { backupStatus, createBackup, listBackups, markSaved, storedBackup } from '../../services/autoBackup';
import { restoreBackup } from '../../services/io/backup/restore';
import type { MethodTable } from '../types';

function record(params: unknown, method: string): Record<string, unknown> {
  const value = params ?? {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new RecallError('VALIDATION', `${method}: params must be an object`);
  }
  return value as Record<string, unknown>;
}

function fileParam(params: unknown, method: string): string {
  const { file } = record(params, method);
  if (typeof file !== 'string' || file === '') {
    throw new RecallError('VALIDATION', `${method}: file is required`, { field: 'file' });
  }
  return file;
}

export const methods: MethodTable = {
  'backup.create': (params, ctx) => {
    const { includeMedia = false } = record(params, 'backup.create');
    if (typeof includeMedia !== 'boolean') {
      throw new RecallError('VALIDATION', 'backup.create: includeMedia must be a boolean', { field: 'includeMedia' });
    }
    return createBackup(ctx, 'manual', includeMedia);
  },
  'backup.list': () => listBackups(),
  'backup.restore': async (params, ctx) => {
    const file = fileParam(params, 'backup.restore');
    const stored = await storedBackup(file);
    return restoreBackup(ctx, stored.blob);
  },
  'backup.download': async (params, ctx) => {
    const file = fileParam(params, 'backup.download');
    const stored = await storedBackup(file);
    await markSaved(ctx);
    return { blob: stored.blob, fileName: stored.file };
  },
  'backup.status': (_params, ctx) => backupStatus(ctx),
  'backup.markSaved': (_params, ctx) => markSaved(ctx),
};
