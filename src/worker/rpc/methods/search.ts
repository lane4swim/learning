// Search method (API-016 search.run; FR-096, FR-097, BR-070). The first page comes back as soon
// as it is full with `total: null` while counting continues; the same query with limit 0 then
// answers `{total, rows: []}` (the "second response" of the total).
import { SORT_COLUMNS, type SortColumn } from '../../../domain/search/sort';
import { RecallError } from '../../../shared/errors';
import { collectionDb } from '../../services/collection';
import { runSearch, type SearchParams } from '../../services/search';
import type { MethodTable } from '../types';

/** §7.12: pages hold at most 200 records. */
export const MAX_PAGE = 200;

function invalid(field: string, message: string): RecallError {
  return new RecallError('VALIDATION', `search.run: ${message}`, { field });
}

function nonNegativeInt(value: unknown, field: string, fallback: number, max = Number.MAX_SAFE_INTEGER): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > max) {
    throw invalid(field, `${field} must be an integer from 0 to ${String(max)}`);
  }
  return value;
}

export function searchParams(params: unknown): SearchParams {
  if (typeof params !== 'object' || params === null) throw invalid('query', 'expects an object parameter');
  const p = params as Record<string, unknown>;
  if (typeof p.query !== 'string') throw invalid('query', 'query must be a string');
  const mode = p.mode ?? 'cards';
  if (mode !== 'cards' && mode !== 'notes') throw invalid('mode', 'mode must be cards or notes');
  let sort: SearchParams['sort'] = { column: 'created', desc: false };
  if (p.sort !== undefined) {
    const s = p.sort as Record<string, unknown> | null;
    const column = s?.column;
    if (typeof s !== 'object' || s === null || !SORT_COLUMNS.includes(column as SortColumn)) {
      throw invalid('sort', `sort.column must be one of ${SORT_COLUMNS.join(', ')}`);
    }
    if (s.desc !== undefined && typeof s.desc !== 'boolean') throw invalid('sort', 'sort.desc must be a boolean');
    sort = { column: column as SortColumn, desc: s.desc === true };
  }
  return {
    query: p.query,
    mode,
    sort,
    offset: nonNegativeInt(p.offset, 'offset', 0),
    limit: nonNegativeInt(p.limit, 'limit', MAX_PAGE, MAX_PAGE),
  };
}

export const methods: MethodTable = {
  'search.run': async (params, ctx) => {
    const parsed = searchParams(params);
    const db = await collectionDb(ctx.services);
    return runSearch(db, parsed, ctx);
  },
};
