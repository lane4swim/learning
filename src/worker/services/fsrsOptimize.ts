// fsrs.optimize (FR-087, API-022, AS-007): fits a preset's FSRS-6 parameters to the revlog of its
// cards. Reads cards and revlog in chunks, then trains batch by batch with progress and cancel
// between batches. Saves nothing: the UI saves the result through presets.save after the user
// confirms (D-62).
import { default_w } from 'ts-fsrs';
import type { Card, CollectionConfig, RevlogEntry } from '../../domain/model/types';
import { createFsrsModel } from '../../domain/scheduler/fsrs/model';
import {
  buildTrainingSet,
  createOptimizer,
  logLoss,
  pretrainInitialStability,
  reviewCount,
} from '../../domain/scheduler/fsrs/optimize';
import { RecallError } from '../../shared/errors';
import type { MethodContext } from '../rpc/types';
import { createReader } from '../store/repo';
import { BULK_CHUNK } from '../store/tx';
import { collectionDb } from './collection';

export const OPTIMIZE_PHASE = 'fsrs.optimize';
/** Anki's threshold: fewer reviews give unreliable parameters. */
export const MIN_REVIEWS = 400;
const DEFAULT_PRESET_ID = 1;
const SEED = 20_261_219;

export interface OptimizeParams {
  presetId: number;
}

export interface OptimizeResult {
  /** The optimised FSRS-6 parameters (21 values, clamped to the FSRS-6 bounds). */
  params: number[];
  /** Mean log loss of `params` on the preset's reviews. */
  logLoss: number;
  /** Mean log loss of the FSRS-6 default parameters. */
  defaultLogLoss: number;
  /** Mean log loss of the preset's current parameters. */
  currentLogLoss: number;
  /** Reviews the loss is computed on. */
  reviews: number;
}

/** Lets the worker handle cancel messages between batches. */
const yieldToEvents = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export async function optimizeParams(params: OptimizeParams, ctx: MethodContext): Promise<OptimizeResult> {
  const db = await collectionDb(ctx.services);
  const reader = createReader(db);
  const meta = (await reader.get('meta', 'config')) as { value: CollectionConfig } | undefined;
  if (!meta) throw new RecallError('INTERNAL', 'The collection has no config (collection.open first)');
  const preset = await reader.get('presets', params.presetId);
  if (!preset) throw new RecallError('NOT_FOUND', `Preset ${String(params.presetId)} not found`);
  const presetIds = new Set((await reader.getAll('presets')).map((p) => p.id));
  const presetOfDeck = new Map<number, number>();
  for (const deck of await reader.getAll('decks')) if (deck.dyn === 0) presetOfDeck.set(deck.id, deck.conf);
  const presetOf = (card: Card): number => {
    const id = presetOfDeck.get(card.odid !== 0 ? card.odid : card.did) ?? DEFAULT_PRESET_ID;
    return presetIds.has(id) ? id : DEFAULT_PRESET_ID;
  };

  // Collect the revlog of the preset's cards, chunk by chunk in card id order.
  const revlog: RevlogEntry[] = [];
  let lastId: number | null = null;
  for (;;) {
    ctx.throwIfCancelled();
    const range: IDBKeyRange | null = lastId === null ? null : IDBKeyRange.lowerBound(lastId, true);
    const chunk: Card[] = await reader.getAll('cards', range, BULK_CHUNK);
    const first = chunk[0];
    const last = chunk.at(-1);
    if (!first || !last) break;
    lastId = last.id;
    const ids = new Set(chunk.filter((c) => presetOf(c) === params.presetId).map((c) => c.id));
    if (ids.size > 0) {
      const entries: RevlogEntry[] = await reader.getAllFromIndex(
        'revlog',
        'cid',
        IDBKeyRange.bound(first.id, last.id),
      );
      for (const r of entries) if (ids.has(r.cid)) revlog.push(r);
    }
    if (chunk.length < BULK_CHUNK) break;
  }

  const crt = meta.value.crt;
  const set = buildTrainingSet(revlog, (ms) => Math.floor((Math.floor(ms / 1000) - crt) / 86_400));
  const reviews = reviewCount(set);
  if (reviews < MIN_REVIEWS) {
    throw new RecallError(
      'VALIDATION',
      `At least ${String(MIN_REVIEWS)} reviews are needed, found ${String(reviews)}`,
      {
        min: MIN_REVIEWS,
        reviews,
      },
    );
  }

  const initial = pretrainInitialStability(set, [...default_w]);
  const optimizer = createOptimizer(set, initial, { seed: SEED });
  ctx.progress({ phase: OPTIMIZE_PHASE, done: 0, total: optimizer.totalSteps });
  while (!optimizer.done) {
    ctx.throwIfCancelled();
    optimizer.step();
    ctx.progress({ phase: OPTIMIZE_PHASE, done: optimizer.stepsDone, total: optimizer.totalSteps });
    await yieldToEvents();
  }
  ctx.throwIfCancelled();

  const result = optimizer.params();
  return {
    params: result,
    logLoss: logLoss(result, set),
    defaultLogLoss: logLoss([...default_w], set),
    currentLogLoss: logLoss([...createFsrsModel(preset).w], set),
    reviews,
  };
}
