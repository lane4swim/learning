// io kind 'backup' (§8.5): export.run writes a backup file (IU-012). inspect/run (restore) follow in IU-016.
import { RecallError } from '../../../../shared/errors';
import type { IoHandler } from '../../../rpc/io-handler';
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

export const handler: IoHandler = {
  export: (params, ctx) => exportBackup(ctx, backupOptions(params)),
};
