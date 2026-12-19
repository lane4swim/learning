// collection.wipe {} → {} (API-026, writer only), once the databases and user caches are gone.
import { RecallError } from '../../../shared/errors';
import { wipeAll } from '../../services/wipe';
import type { MethodTable } from '../types';

export const methods: MethodTable = {
  'collection.wipe': (params, ctx) => {
    if (params !== undefined && (typeof params !== 'object' || params === null || Object.keys(params).length > 0)) {
      throw new RecallError('VALIDATION', 'collection.wipe takes no parameters');
    }
    return wipeAll(ctx).then(() => ({}));
  },
};
