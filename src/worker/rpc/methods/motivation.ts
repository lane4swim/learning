// motivation.* (API-027…API-030, EP-12): daily goal and streak, session summary, deck progress,
// memory forecast, achievements and the streak pause.
import { RecallError } from '../../../shared/errors';
import {
  motivationAchievements,
  motivationDeck,
  motivationForecast,
  motivationPause,
  motivationSession,
  motivationToday,
} from '../../services/motivation';
import type { MethodTable } from '../types';

function record(params: unknown, method: string): Record<string, unknown> {
  if (typeof params !== 'object' || params === null || Array.isArray(params)) {
    throw new RecallError('VALIDATION', `${method} takes an object`);
  }
  return params as Record<string, unknown>;
}

function integer(
  p: Record<string, unknown>,
  field: string,
  min = Number.MIN_SAFE_INTEGER,
  max = Number.MAX_SAFE_INTEGER,
): number {
  const value = p[field];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new RecallError('VALIDATION', `${field} must be a whole number from ${String(min)} to ${String(max)}`, {
      field,
    });
  }
  return value;
}

const now = (p: Record<string, unknown>): number => integer(p, 'now', 0);

export const methods: MethodTable = {
  'motivation.today': (params, ctx) => motivationToday(ctx, now(record(params, 'motivation.today'))),
  'motivation.session': (params, ctx) => {
    const p = record(params, 'motivation.session');
    return motivationSession(ctx, integer(p, 'deckId'), integer(p, 'since', 0));
  },
  'motivation.deck': (params, ctx) => {
    const p = record(params, 'motivation.deck');
    return motivationDeck(ctx, integer(p, 'deckId'), now(p));
  },
  'motivation.forecast': (params, ctx) => {
    const p = record(params, 'motivation.forecast');
    const deckId = p.deckId === undefined || p.deckId === null ? null : integer(p, 'deckId');
    const days = p.days === undefined ? 30 : integer(p, 'days', 1, 3650);
    return motivationForecast(ctx, deckId, now(p), days);
  },
  'motivation.achievements': (params, ctx) =>
    motivationAchievements(ctx, now(record(params, 'motivation.achievements'))),
  'motivation.pause': (params, ctx) => {
    const p = record(params, 'motivation.pause');
    if (typeof p.paused !== 'boolean')
      throw new RecallError('VALIDATION', 'paused must be true or false', { field: 'paused' });
    return motivationPause(ctx, p.paused, now(p));
  },
};
