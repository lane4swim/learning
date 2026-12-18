// Deck methods (API-003 decks.tree, API-004 deck commands; FR-025, FR-026, FR-028, FR-033).
import { RecallError } from '../../../shared/errors';
import {
  createDeck,
  deckDeletionInfo,
  deckOverview,
  deleteDeck,
  loadDeckTree,
  renameDeck,
  reparentDeck,
  setDeckCollapsed,
} from '../../services/decks';
import type { MethodTable } from '../types';

type Params = Record<string, unknown>;

function record(params: unknown, method: string): Params {
  if (params === undefined) return {};
  if (typeof params !== 'object' || params === null) {
    throw new RecallError('VALIDATION', `${method} expects an object parameter`);
  }
  return params as Params;
}

function deckId(p: Params, key: string, method: string): number {
  const value = p[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new RecallError('VALIDATION', `${method}: ${key} must be an integer`, { field: key });
  }
  return value;
}

function nameParam(p: Params, method: string): string {
  if (typeof p.name !== 'string')
    throw new RecallError('VALIDATION', `${method}: name must be a string`, { field: 'name' });
  return p.name;
}

function nowParam(p: Params, method: string): number | undefined {
  const { now } = p;
  if (now === undefined) return undefined;
  if (typeof now !== 'number' || !Number.isFinite(now)) {
    throw new RecallError('VALIDATION', `${method}: now must be epoch milliseconds`, { field: 'now' });
  }
  return now;
}

export const methods: MethodTable = {
  'decks.tree': (params, ctx) => loadDeckTree(ctx.services, nowParam(record(params, 'decks.tree'), 'decks.tree')),
  'decks.overview': (params, ctx) => {
    const p = record(params, 'decks.overview');
    return deckOverview(ctx.services, deckId(p, 'id', 'decks.overview'), nowParam(p, 'decks.overview'));
  },
  'decks.create': (params, ctx) => createDeck(ctx.services, nameParam(record(params, 'decks.create'), 'decks.create')),
  'decks.rename': (params, ctx) => {
    const p = record(params, 'decks.rename');
    return renameDeck(ctx.services, deckId(p, 'id', 'decks.rename'), nameParam(p, 'decks.rename'));
  },
  'decks.reparent': (params, ctx) => {
    const p = record(params, 'decks.reparent');
    const parentId = p.parentId === null ? null : deckId(p, 'parentId', 'decks.reparent');
    return reparentDeck(ctx.services, deckId(p, 'id', 'decks.reparent'), parentId);
  },
  'decks.setCollapsed': (params, ctx) => {
    const p = record(params, 'decks.setCollapsed');
    if (typeof p.collapsed !== 'boolean') {
      throw new RecallError('VALIDATION', 'decks.setCollapsed: collapsed must be a boolean', { field: 'collapsed' });
    }
    return setDeckCollapsed(ctx.services, deckId(p, 'id', 'decks.setCollapsed'), p.collapsed);
  },
  'decks.deleteInfo': (params, ctx) =>
    deckDeletionInfo(ctx.services, deckId(record(params, 'decks.deleteInfo'), 'id', 'decks.deleteInfo')),
  'decks.delete': (params, ctx) =>
    deleteDeck(ctx.services, deckId(record(params, 'decks.delete'), 'id', 'decks.delete')),
};
