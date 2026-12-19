// collection.check (API-002, FR-009) and media.check / media.deleteUnused (API-010, FR-054).
// Writer only: the read-only lock refuses them with READ_ONLY (§9.5).
import { RecallError } from '../../../shared/errors';
import { checkCollection, checkMedia, deleteUnusedMedia } from '../../services/check';
import type { MethodTable } from '../types';

function noParams(params: unknown, method: string): void {
  if (params === undefined) return;
  if (
    typeof params !== 'object' ||
    params === null ||
    Object.getPrototypeOf(params) !== Object.prototype ||
    Object.keys(params).length > 0
  ) {
    throw new RecallError('VALIDATION', `${method} takes no parameters`);
  }
}

function namesParam(params: unknown): string[] {
  const names = (params as { names?: unknown } | null | undefined)?.names;
  if (!Array.isArray(names) || !names.every((n): n is string => typeof n === 'string')) {
    throw new RecallError('VALIDATION', 'media.deleteUnused: names must be a list of file names', { field: 'names' });
  }
  return names;
}

export const methods: MethodTable = {
  'collection.check': (params, ctx) => {
    noParams(params, 'collection.check');
    return checkCollection(ctx);
  },
  'media.check': (params, ctx) => {
    noParams(params, 'media.check');
    ctx.services.lock.assertWriter();
    return checkMedia(ctx);
  },
  'media.deleteUnused': (params, ctx) => deleteUnusedMedia(ctx, namesParam(params)),
};
