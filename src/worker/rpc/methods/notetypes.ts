// API-006 notetypes.*: list (with note counts, FR-035), get, save, clone and delete.
// save {notetype} → {schemaChanged, cardsAdded}: fields and templates carry their stored `ord`
// (null for a new one), `sortf` indexes the submitted field list; clone {notetypeId | stock, name?}
// → the new note type; delete {notetypeId} → {notes, cards}.
import { RecallError } from '../../../shared/errors';
import {
  cloneNotetype,
  deleteNotetype,
  getNotetype,
  listNotetypes,
  saveNotetype,
  type NotetypeInput,
} from '../../services/notetypes';
import type { MethodTable } from '../types';

export type { NotetypeSummary } from '../../services/notetypes';

type Params = Record<string, unknown>;

const isRecord = (value: unknown): value is Params =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function record(params: unknown, method: string): Params {
  if (!isRecord(params)) throw new RecallError('VALIDATION', `${method}: params must be an object`);
  return params;
}

function id(p: Params, key: string, method: string): number {
  const value = p[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new RecallError('VALIDATION', `${method}: ${key} must be an integer`, { field: key });
  }
  return value;
}

const isOrd = (value: unknown): boolean => value === null || (typeof value === 'number' && Number.isInteger(value));
const isString = (value: unknown): value is string => typeof value === 'string';

/** The shape save relies on; field and template options beyond it pass through unchanged. */
function notetypeInput(value: unknown): NotetypeInput {
  const bad = (field: string): never => {
    throw new RecallError('VALIDATION', `notetypes.save: ${field} has the wrong type`, { field });
  };
  if (!isRecord(value)) return bad('notetype');
  if (typeof value.id !== 'number') bad('id');
  if (!isString(value.name)) bad('name');
  if (!isString(value.css)) bad('css');
  if (typeof value.sortf !== 'number') bad('sortf');
  const { flds, tmpls } = value;
  if (!Array.isArray(flds) || !flds.every((f) => isRecord(f) && isString(f.name) && isOrd(f.ord))) bad('flds');
  const templateOk = (t: unknown): boolean =>
    isRecord(t) &&
    isString(t.name) &&
    isOrd(t.ord) &&
    isString(t.qfmt) &&
    isString(t.afmt) &&
    isString(t.bqfmt ?? '') &&
    isString(t.bafmt ?? '') &&
    (t.did === null || t.did === undefined || typeof t.did === 'number');
  if (!Array.isArray(tmpls) || !tmpls.every(templateOk)) bad('tmpls');
  // Browser formats and the deck override may be absent in a hand-written note type.
  type Loose = Omit<NotetypeInput['tmpls'][number], 'bqfmt' | 'bafmt' | 'did'> & {
    bqfmt?: string;
    bafmt?: string;
    did?: number | null;
  };
  const input = value as unknown as Omit<NotetypeInput, 'tmpls'> & { tmpls: Loose[] };
  return {
    ...input,
    tmpls: input.tmpls.map((t) => ({ ...t, bqfmt: t.bqfmt ?? '', bafmt: t.bafmt ?? '', did: t.did ?? null })),
  };
}

export const methods: MethodTable = {
  'notetypes.list': (params, ctx) => {
    if (params !== undefined) record(params, 'notetypes.list');
    return listNotetypes(ctx.services);
  },
  'notetypes.get': (params, ctx) =>
    getNotetype(ctx.services, id(record(params, 'notetypes.get'), 'notetypeId', 'notetypes.get')),
  'notetypes.save': (params, ctx) =>
    saveNotetype(ctx.services, notetypeInput(record(params, 'notetypes.save').notetype)),
  'notetypes.clone': (params, ctx) => {
    const m = 'notetypes.clone';
    const p = record(params, m);
    if (p.name !== undefined && !isString(p.name))
      throw new RecallError('VALIDATION', `${m}: name must be a string`, { field: 'name' });
    const name = p.name;
    if (p.notetypeId !== undefined && p.stock === undefined)
      return cloneNotetype(ctx.services, { notetypeId: id(p, 'notetypeId', m) }, name);
    if (p.stock !== undefined && p.notetypeId === undefined && isString(p.stock))
      return cloneNotetype(ctx.services, { stock: p.stock }, name);
    throw new RecallError('VALIDATION', `${m}: give either notetypeId or stock`, { field: 'notetypeId' });
  },
  'notetypes.delete': (params, ctx) =>
    deleteNotetype(ctx, id(record(params, 'notetypes.delete'), 'notetypeId', 'notetypes.delete')),
};
