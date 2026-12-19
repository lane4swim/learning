// settings.get / settings.set (API-024).
import { RecallError } from '../../../shared/errors';
import { getSettings, parseChange, setSettings } from '../../services/settings';
import type { MethodTable } from '../types';

export const methods: MethodTable = {
  'settings.get': (params, ctx) => {
    if (params !== undefined && (typeof params !== 'object' || params === null || Object.keys(params).length > 0)) {
      throw new RecallError('VALIDATION', 'settings.get takes no parameters');
    }
    return getSettings(ctx);
  },
  'settings.set': (params, ctx) => setSettings(ctx, parseChange(params)),
};
