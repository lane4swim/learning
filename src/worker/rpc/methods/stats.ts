// stats.rebuild (BR-071, FR-009) and stats.get (API-021, IU-048).
import { RecallError } from '../../../shared/errors';
import { getStats, statsParams } from '../../services/stats';
import { rebuildStats } from '../../services/statsRebuild';
import type { MethodTable } from '../types';

function isEmptyParams(params: unknown): boolean {
  if (params === undefined) return true;
  return (
    typeof params === 'object' &&
    params !== null &&
    Object.getPrototypeOf(params) === Object.prototype &&
    Object.keys(params).length === 0
  );
}

export const methods: MethodTable = {
  'stats.rebuild': (params, ctx) => {
    if (!isEmptyParams(params)) throw new RecallError('VALIDATION', 'stats.rebuild takes no parameters');
    return rebuildStats(ctx);
  },
  'stats.get': (params, ctx) => getStats(ctx.services, statsParams(params)),
};
