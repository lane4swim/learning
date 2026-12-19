// Browser methods (API-017): browse.bulk {ids[] | query, mode, action, args} → {affected}, with
// the actions registered by file in src/worker/services/browse/actions/; browse.today → {today,
// now}, the scheduler day the Due column counts from.
import { RecallError } from '../../../shared/errors';
import { bulkParams, runBulk } from '../../services/browse/bulk';
import { browseToday } from '../../services/browse/today';
import type { MethodTable } from '../types';

export const methods: MethodTable = {
  'browse.bulk': (params, ctx) => runBulk(ctx, bulkParams(params)),
  'browse.today': (params, ctx) => {
    if (params !== undefined && (typeof params !== 'object' || params === null || Object.keys(params).length > 0)) {
      throw new RecallError('VALIDATION', 'browse.today takes no parameters', { field: 'params' });
    }
    return browseToday(ctx.services);
  },
};
