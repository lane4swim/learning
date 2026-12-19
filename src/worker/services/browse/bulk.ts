// browse.bulk (API-017, FR-099): a selection of card or note ids, or a search whose matches are
// the selection, and an action registered by file in ./actions/ (each exports name, validate and
// run). The selection is resolved before the action's single command; a run on nothing writes
// nothing.
import { RecallError } from '../../../shared/errors';
import type { MethodContext } from '../../rpc/types';
import { collectionDb } from '../collection';
import { searchIds } from '../search';
import type { BulkAction, BulkMode } from './commands';

const modules = import.meta.glob<BulkAction>('./actions/*.ts', { eager: true });
const ACTIONS = new Map<string, BulkAction>(Object.values(modules).map((action) => [action.name, action]));

export interface BulkParams {
  /** Card ids (mode cards) or note ids (mode notes); or give `query`. */
  ids?: number[];
  /** A search (FR-097) whose matches in `mode` are the selection. */
  query?: string;
  mode: BulkMode;
  action: string;
  args?: unknown;
}

export interface BulkResult {
  affected: number;
}

interface BulkEnv {
  now(): number;
}

let env: BulkEnv = { now: () => Date.now() };

/** Tests fix the clock; the returned function restores the previous one. */
export function setBulkEnv(next: BulkEnv): () => void {
  const previous = env;
  env = next;
  return () => {
    env = previous;
  };
}

/** The registered action names. */
export function bulkActionNames(): string[] {
  return [...ACTIONS.keys()];
}

function invalid(field: string, message: string): RecallError {
  return new RecallError('VALIDATION', `browse.bulk: ${message}`, { field });
}

export function bulkParams(params: unknown): BulkParams {
  if (typeof params !== 'object' || params === null || Array.isArray(params)) {
    throw invalid('params', 'expects an object parameter');
  }
  const p = params as Record<string, unknown>;
  if (p.mode !== 'cards' && p.mode !== 'notes') throw invalid('mode', 'mode must be cards or notes');
  if (typeof p.action !== 'string' || !ACTIONS.has(p.action)) {
    throw invalid('action', `action must be one of ${bulkActionNames().join(', ')}`);
  }
  const hasIds = p.ids !== undefined;
  const hasQuery = p.query !== undefined;
  if (hasIds === hasQuery) throw invalid('ids', 'give either ids or query');
  if (hasIds && (!Array.isArray(p.ids) || !p.ids.every((id) => typeof id === 'number' && Number.isSafeInteger(id)))) {
    throw invalid('ids', 'ids must be an array of integers');
  }
  if (hasQuery && typeof p.query !== 'string') throw invalid('query', 'query must be a string');
  return {
    ...(hasIds ? { ids: p.ids as number[] } : { query: p.query as string }),
    mode: p.mode,
    action: p.action,
    args: p.args,
  };
}

export async function runBulk(ctx: MethodContext, params: BulkParams): Promise<BulkResult> {
  const action = ACTIONS.get(params.action);
  if (!action) throw invalid('action', `unknown action ${params.action}`);
  const args = action.validate(params.args);
  const ids = params.ids ?? (await searchIds(await collectionDb(ctx.services), params.query ?? '', params.mode));
  if (ids.length === 0) return { affected: 0 };
  ctx.throwIfCancelled();
  const affected = await action.run(
    { ctx, selection: { mode: params.mode, ids }, name: action.name, nowMs: env.now() },
    args,
  );
  return { affected };
}
