// stats.rebuild (BR-071, FR-009). stats.get comes with IU-048.
import { RecallError } from '../../../shared/errors';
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
};
