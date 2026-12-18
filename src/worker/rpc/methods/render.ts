// render.card (API-015, FR-056…FR-060).
import { RecallError } from '../../../shared/errors';
import { renderRequest, type NoteDraft, type RenderRequest } from '../../services/render';
import type { MethodTable } from '../types';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');

function invalid(message: string): never {
  throw new RecallError('VALIDATION', `render.card: ${message}`);
}

function parseDraft(value: unknown): NoteDraft {
  if (!isObject(value) || !isId(value.mid) || !isStrings(value.fields)) invalid('noteDraft needs mid and fields[]');
  const draft: NoteDraft = { mid: value.mid, fields: value.fields };
  if (value.tags !== undefined) draft.tags = isStrings(value.tags) ? value.tags : invalid('tags must be strings');
  if (value.did !== undefined) draft.did = isId(value.did) ? value.did : invalid('did must be an id');
  return draft;
}

export function parseRenderParams(params: unknown): RenderRequest {
  if (!isObject(params)) invalid('params must be an object');
  const { side, typed } = params;
  if (side !== 'front' && side !== 'back') invalid("side must be 'front' or 'back'");
  if (typed !== undefined && typeof typed !== 'string') invalid('typed must be a string');
  const extra = typed === undefined ? {} : { typed };
  if ('cardId' in params) {
    if (!isId(params.cardId)) invalid('cardId must be an id');
    return { cardId: params.cardId, side, ...extra };
  }
  if ('noteDraft' in params) {
    const ord = params.ord;
    if (!isId(ord) || ord < 0) invalid('ord must be a card ordinal');
    return { noteDraft: parseDraft(params.noteDraft), ord, side, ...extra };
  }
  return invalid('cardId or noteDraft is required');
}

export const methods: MethodTable = {
  'render.card': (params, ctx) => renderRequest(ctx.services, parseRenderParams(params)),
};
