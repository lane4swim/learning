// fsrs.computeStates (FR-086, BR-039, API-022): gives every card a FSRS memory state from its
// review history (or derived from its SM-2 fields), chunk by chunk, one command per chunk.
import type { IDBPDatabase } from 'idb';
import { memoryStateFromRevlog, type StateSource } from '../../domain/scheduler/fsrs/history';
import { createFsrsModel, type FsrsModel } from '../../domain/scheduler/fsrs/model';
import type { Card, CollectionConfig, Deck, Preset, RevlogEntry } from '../../domain/model/types';
import { RecallError } from '../../shared/errors';
import type { MethodContext } from '../rpc/types';
import { createReader, createRepo } from '../store/repo';
import { BULK_CHUNK, runCommand } from '../store/tx';
import { collectionDb } from './collection';

export const COMPUTE_STATES_PHASE = 'fsrs.computeStates';
const DEFAULT_PRESET_ID = 1;

export interface ComputeStatesParams {
  /** Only the cards whose (home) deck uses this preset; all cards if omitted. */
  presetId?: number;
}

export interface ComputeStatesResult {
  /** Cards in scope. */
  cards: number;
  fromHistory: number;
  fromSm2: number;
  /** Cards left without a state (new, or no usable history and no interval). */
  none: number;
}

interface Scope {
  config: CollectionConfig;
  models: Map<number, FsrsModel>;
  presetOfDeck: Map<number, number>;
}

async function loadScope(db: IDBPDatabase): Promise<Scope> {
  const reader = createReader(db);
  const meta = (await reader.get('meta', 'config')) as { value: CollectionConfig } | undefined;
  if (!meta) throw new RecallError('INTERNAL', 'The collection has no config (collection.open first)');
  const presets: Preset[] = await reader.getAll('presets');
  const decks: Deck[] = await reader.getAll('decks');
  const models = new Map(presets.map((p) => [p.id, createFsrsModel(p)] as const));
  const presetOfDeck = new Map<number, number>();
  for (const deck of decks) if (deck.dyn === 0) presetOfDeck.set(deck.id, deck.conf);
  return { config: meta.value, models, presetOfDeck };
}

/** Preset id of a card: its home deck's preset (filtered decks via odid), else the default. */
function presetOf(card: Card, scope: Scope): number {
  const deckId = card.odid !== 0 ? card.odid : card.did;
  const id = scope.presetOfDeck.get(deckId) ?? DEFAULT_PRESET_ID;
  return scope.models.has(id) ? id : DEFAULT_PRESET_ID;
}

interface Update {
  id: number;
  fsrs: NonNullable<Card['fsrs']>;
}

export async function computeStates(params: ComputeStatesParams, ctx: MethodContext): Promise<ComputeStatesResult> {
  const db = await collectionDb(ctx.services);
  const scope = await loadScope(db);
  const reader = createReader(db);
  const total = await reader.count('cards');
  const counts: Record<StateSource, number> = { history: 0, sm2: 0, none: 0 };
  let done = 0;
  let lastId: number | null = null;

  for (;;) {
    ctx.throwIfCancelled();
    const range: IDBKeyRange | null = lastId === null ? null : IDBKeyRange.lowerBound(lastId, true);
    const chunk: Card[] = await reader.getAll('cards', range, BULK_CHUNK);
    const first = chunk[0];
    const last = chunk.at(-1);
    if (!first || !last) break;
    lastId = last.id;

    const inScope = chunk.filter((c) => params.presetId === undefined || presetOf(c, scope) === params.presetId);
    const revlog: RevlogEntry[] =
      inScope.length > 0 ? await reader.getAllFromIndex('revlog', 'cid', IDBKeyRange.bound(first.id, last.id)) : [];
    const byCard = new Map<number, RevlogEntry[]>();
    for (const r of revlog) {
      const list = byCard.get(r.cid);
      if (list) list.push(r);
      else byCard.set(r.cid, [r]);
    }

    const updates: Update[] = [];
    for (const card of inScope) {
      const model = scope.models.get(presetOf(card, scope));
      if (!model) continue;
      const derived = memoryStateFromRevlog(card, byCard.get(card.id) ?? [], model, scope.config);
      counts[derived.source] += 1;
      if (!derived.state) continue;
      const fsrs: Update['fsrs'] = { s: derived.state.stability, d: derived.state.difficulty, dr: model.retention };
      if (derived.lrt !== undefined) fsrs.lrt = derived.lrt;
      updates.push({ id: card.id, fsrs });
    }

    if (updates.length > 0) {
      await runCommand(db, ['cards'], ctx.services.lock, async (tx) => {
        const repo = createRepo(tx);
        for (const update of updates) {
          // Read again inside the command so a concurrent change to other fields is kept.
          const fresh = await repo.get('cards', update.id);
          if (fresh) await repo.put('cards', { ...fresh, fsrs: update.fsrs });
        }
      });
    }
    done += chunk.length;
    ctx.progress({ phase: COMPUTE_STATES_PHASE, done, total });
    if (chunk.length < BULK_CHUNK) break;
  }

  return {
    cards: counts.history + counts.sm2 + counts.none,
    fromHistory: counts.history,
    fromSm2: counts.sm2,
    none: counts.none,
  };
}
