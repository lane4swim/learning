// io kind 'backup' (§8.5): export.run writes a backup file (IU-012); import.inspect and import.run
// validate and restore one (IU-016).
import { isBackupFileName } from '../../../../domain/backup/format';
import { RecallError } from '../../../../shared/errors';
import type { IoHandler } from '../../../rpc/io-handler';
import { inspectBackup, restoreBackup, type RestoreOptions } from './restore';
import { exportBackup, type BackupOptions } from './writer';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function backupOptions(params: Record<string, unknown>): BackupOptions {
  const { scope, options = {} } = params;
  if (scope !== undefined && scope !== 'collection') {
    throw new RecallError('VALIDATION', 'Only scope "collection" is supported (FR-134 is not in release 1)', {
      field: 'scope',
    });
  }
  if (!isRecord(options)) throw new RecallError('VALIDATION', 'options must be an object', { field: 'options' });
  const { includeMedia = true, app } = options;
  if (typeof includeMedia !== 'boolean') {
    throw new RecallError('VALIDATION', 'options.includeMedia must be a boolean', { field: 'options.includeMedia' });
  }
  if (app === undefined) return { includeMedia };
  if (!isRecord(app) || typeof app.version !== 'string' || typeof app.commit !== 'string') {
    throw new RecallError('VALIDATION', 'options.app must be {version, commit}', { field: 'options.app' });
  }
  return { includeMedia, app: { version: app.version, commit: app.commit } };
}

function fileParam(params: Record<string, unknown>): Blob {
  const { file } = params;
  if (typeof Blob === 'undefined' || !(file instanceof Blob)) {
    throw new RecallError('VALIDATION', 'file is required', { field: 'file' });
  }
  return file;
}

function restoreOptions(params: Record<string, unknown>): RestoreOptions {
  const { options = {} } = params;
  if (!isRecord(options)) throw new RecallError('VALIDATION', 'options must be an object', { field: 'options' });
  const halt = options.e2eHalt;
  return halt === 'beforeSwitch' || halt === 'afterSwitch' ? { e2eHalt: halt } : {};
}

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];

export const handler: IoHandler = {
  priority: 10,
  /** A ZIP file, or any file named *.rekal or *.recall (so a damaged backup is reported as such, D-74). */
  async detect(file) {
    if (file.name !== undefined && isBackupFileName(file.name)) return true;
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    return ZIP_SIGNATURE.every((byte, i) => head[i] === byte);
  },
  inspect: (params) => inspectBackup(fileParam(params)),
  run: (params, ctx) => restoreBackup(ctx, fileParam(params), restoreOptions(params)),
  export: (params, ctx) => exportBackup(ctx, backupOptions(params)),
};
