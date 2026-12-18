// API-006 notetypes.* — read-only part: notetypes.list, needed by the import mapping (IU-013,
// approved deviation). IU-043 adds get/save/clone/delete to this file.
import type { Notetype } from '../../../domain/model/types';
import { RecallError } from '../../../shared/errors';
import { collectionDb } from '../../services/collection';
import { createReader } from '../../store/repo';
import type { MethodTable } from '../types';

export interface NotetypeSummary {
  id: number;
  name: string;
  type: 0 | 1;
  /** Field names in field order (ord). */
  fields: string[];
}

export const methods: MethodTable = {
  'notetypes.list': async (params, ctx) => {
    if (params !== undefined && (typeof params !== 'object' || params === null || Array.isArray(params))) {
      throw new RecallError('VALIDATION', 'notetypes.list: params must be an object');
    }
    const notetypes: Notetype[] = await createReader(await collectionDb(ctx.services)).getAll('notetypes');
    return notetypes
      .map((nt): NotetypeSummary => ({
        id: nt.id,
        name: nt.name,
        type: nt.type,
        fields: [...nt.flds].sort((a, b) => a.ord - b.ord).map((field) => field.name),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
};
