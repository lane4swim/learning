// Card and note actions (API-013): study.bury, study.suspend, study.flag and study.mark take
// `{cardId}` or `{noteId}` (exactly one). bury/suspend/mark take an optional boolean to reverse
// the action (`bury: false` unburies, `suspend: false` unsuspends, `mark: false` unmarks);
// flag takes `flag` 0–7. Each returns `{changed}`.
import { RecallError } from '../../../shared/errors';
import { buryCards, flagCards, markNotes, suspendCards, type ActionTarget } from '../../services/cardActions';
import type { MethodTable } from '../types';

type Params = Record<string, unknown>;

function record(params: unknown, method: string): Params {
  if (typeof params !== 'object' || params === null) {
    throw new RecallError('VALIDATION', `${method} expects an object parameter`);
  }
  return params as Params;
}

function id(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function target(p: Params, method: string): ActionTarget {
  const hasCard = p.cardId !== undefined;
  const hasNote = p.noteId !== undefined;
  if (hasCard === hasNote) {
    throw new RecallError('VALIDATION', `${method}: give either cardId or noteId`, { field: 'cardId' });
  }
  if (hasCard) {
    if (!id(p.cardId)) throw new RecallError('VALIDATION', `${method}: cardId must be an integer`, { field: 'cardId' });
    return { cardId: p.cardId };
  }
  if (!id(p.noteId)) throw new RecallError('VALIDATION', `${method}: noteId must be an integer`, { field: 'noteId' });
  return { noteId: p.noteId };
}

function flag(p: Params, key: string, method: string): boolean {
  const value = p[key] ?? true;
  if (typeof value !== 'boolean') {
    throw new RecallError('VALIDATION', `${method}: ${key} must be a boolean`, { field: key });
  }
  return value;
}

export const methods: MethodTable = {
  'study.bury': (params, ctx) => {
    const p = record(params, 'study.bury');
    return buryCards(ctx.services, target(p, 'study.bury'), flag(p, 'bury', 'study.bury'));
  },
  'study.suspend': (params, ctx) => {
    const p = record(params, 'study.suspend');
    return suspendCards(ctx.services, target(p, 'study.suspend'), flag(p, 'suspend', 'study.suspend'));
  },
  'study.flag': (params, ctx) => {
    const p = record(params, 'study.flag');
    const value = p.flag;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 7) {
      throw new RecallError('VALIDATION', 'study.flag: flag must be an integer from 0 to 7', { field: 'flag' });
    }
    return flagCards(ctx.services, target(p, 'study.flag'), value);
  },
  'study.mark': (params, ctx) => {
    const p = record(params, 'study.mark');
    return markNotes(ctx.services, target(p, 'study.mark'), flag(p, 'mark', 'study.mark'));
  },
};
