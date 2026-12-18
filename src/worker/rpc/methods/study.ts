// Study methods (API-011 study.start, API-012 study.answer, and study.next for waiting; FR-068,
// FR-070, FR-073).
import { RecallError } from '../../../shared/errors';
import type { Rating } from '../../../domain/scheduler/answer';
import { answerCard, showNext, startSession } from '../../services/study';
import type { MethodTable } from '../types';

type Params = Record<string, unknown>;

function record(params: unknown, method: string): Params {
  if (typeof params !== 'object' || params === null) {
    throw new RecallError('VALIDATION', `${method} expects an object parameter`);
  }
  return params as Params;
}

function integer(p: Params, key: string, method: string): number {
  const value = p[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new RecallError('VALIDATION', `${method}: ${key} must be an integer`, { field: key });
  }
  return value;
}

function sessionId(p: Params, method: string): string {
  if (typeof p.sessionId !== 'string' || p.sessionId === '') {
    throw new RecallError('VALIDATION', `${method}: sessionId must be a string`, { field: 'sessionId' });
  }
  return p.sessionId;
}

function rating(p: Params, method: string): Rating {
  const value = p.rating;
  if (value !== 1 && value !== 2 && value !== 3 && value !== 4) {
    throw new RecallError('VALIDATION', `${method}: rating must be 1, 2, 3 or 4`, { field: 'rating' });
  }
  return value;
}

function timeMs(p: Params, method: string): number {
  const value = p.timeMs;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new RecallError('VALIDATION', `${method}: timeMs must be a non-negative number`, { field: 'timeMs' });
  }
  return value;
}

export const methods: MethodTable = {
  'study.start': (params, ctx) =>
    startSession(ctx.services, integer(record(params, 'study.start'), 'deckId', 'study.start')),
  'study.answer': (params, ctx) => {
    const p = record(params, 'study.answer');
    return answerCard(ctx.services, {
      sessionId: sessionId(p, 'study.answer'),
      cardId: integer(p, 'cardId', 'study.answer'),
      rating: rating(p, 'study.answer'),
      timeMs: timeMs(p, 'study.answer'),
    });
  },
  'study.next': (params, ctx) => showNext(ctx.services, sessionId(record(params, 'study.next'), 'study.next')),
};
