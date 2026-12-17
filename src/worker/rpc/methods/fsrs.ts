// fsrs.computeStates (API-022, FR-086).
import { RecallError } from '../../../shared/errors';
import { computeStates, type ComputeStatesParams } from '../../services/fsrsStates';
import type { MethodTable } from '../types';

function parseParams(params: unknown): ComputeStatesParams {
  if (params === undefined) return {};
  if (typeof params !== 'object' || params === null || Object.getPrototypeOf(params) !== Object.prototype) {
    throw new RecallError('VALIDATION', 'fsrs.computeStates takes an object');
  }
  const { presetId, ...rest } = params as Record<string, unknown>;
  if (Object.keys(rest).length > 0) {
    throw new RecallError('VALIDATION', `Unknown parameter: ${Object.keys(rest).join(', ')}`);
  }
  if (presetId === undefined) return {};
  if (typeof presetId !== 'number' || !Number.isSafeInteger(presetId)) {
    throw new RecallError('VALIDATION', 'presetId must be an integer');
  }
  return { presetId };
}

export const methods: MethodTable = {
  'fsrs.computeStates': (params, ctx) => computeStates(parseParams(params), ctx),
};
