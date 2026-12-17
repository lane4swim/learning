// collection.open (API-001, FR-002).
import { RecallError } from '../../../shared/errors';
import { openCollection } from '../../services/collection';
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
  'collection.open': (params, ctx) => {
    if (!isEmptyParams(params)) throw new RecallError('VALIDATION', 'collection.open takes no parameters');
    return openCollection(ctx.services);
  },
};
