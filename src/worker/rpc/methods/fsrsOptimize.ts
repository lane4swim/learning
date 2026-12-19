// fsrs.optimize (API-022, FR-087).
import { RecallError } from '../../../shared/errors';
import { optimizeParams, type OptimizeParams } from '../../services/fsrsOptimize';
import type { MethodTable } from '../types';

function parseParams(params: unknown): OptimizeParams {
  if (typeof params !== 'object' || params === null || Object.getPrototypeOf(params) !== Object.prototype) {
    throw new RecallError('VALIDATION', 'fsrs.optimize takes an object');
  }
  const { presetId, ...rest } = params as Record<string, unknown>;
  if (Object.keys(rest).length > 0) {
    throw new RecallError('VALIDATION', `Unknown parameter: ${Object.keys(rest).join(', ')}`);
  }
  if (typeof presetId !== 'number' || !Number.isSafeInteger(presetId)) {
    throw new RecallError('VALIDATION', 'presetId must be an integer');
  }
  return { presetId };
}

export const methods: MethodTable = {
  'fsrs.optimize': (params, ctx) => optimizeParams(parseParams(params), ctx),
};
