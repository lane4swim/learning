// Notes (API-007, API-008): notes.add {notetypeId, deckId, fields[], tags[]} →
// {noteId, cardIds[], duplicate}; notes.update {noteId, fields[], tags[]} →
// {cardIds[], cardsAdded, warnings[]}; notes.delete {noteIds[]} → {deleted, cards};
// notes.get {noteId} → {note, cardIds[]}; notes.tags {prefix?, limit?} → string[];
// notes.renameTag {from, to} → {changed}.
import { RecallError } from '../../../shared/errors';
import { addNote, deleteNotes, getNote, listTags, renameTag, updateNote } from '../../services/notes';
import type { MethodTable } from '../types';

type Params = Record<string, unknown>;

function record(params: unknown, method: string): Params {
  if (typeof params !== 'object' || params === null) {
    throw new RecallError('VALIDATION', `${method} expects an object parameter`);
  }
  return params as Params;
}

function id(p: Params, key: string, method: string): number {
  const value = p[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new RecallError('VALIDATION', `${method}: ${key} must be an integer`, { field: key });
  }
  return value;
}

function strings(p: Params, key: string, method: string, fallback?: string[]): string[] {
  const value = p[key] ?? fallback;
  if (!Array.isArray(value) || !value.every((v): v is string => typeof v === 'string')) {
    throw new RecallError('VALIDATION', `${method}: ${key} must be an array of strings`, { field: key });
  }
  return value;
}

function ids(p: Params, key: string, method: string): number[] {
  const value = p[key];
  if (!Array.isArray(value) || !value.every((v): v is number => typeof v === 'number' && Number.isSafeInteger(v))) {
    throw new RecallError('VALIDATION', `${method}: ${key} must be an array of integers`, { field: key });
  }
  return value;
}

/** One tag: non-empty, without whitespace. */
function tag(p: Params, key: string, method: string): string {
  const value = p[key];
  if (typeof value !== 'string' || value === '' || /\s/u.test(value)) {
    throw new RecallError('VALIDATION', `${method}: ${key} must be one tag without spaces`, { field: key });
  }
  return value;
}

export const methods: MethodTable = {
  'notes.add': (params, ctx) => {
    const m = 'notes.add';
    const p = record(params, m);
    return addNote(ctx.services, {
      notetypeId: id(p, 'notetypeId', m),
      deckId: id(p, 'deckId', m),
      fields: strings(p, 'fields', m),
      tags: strings(p, 'tags', m, []),
    });
  },
  'notes.update': (params, ctx) => {
    const m = 'notes.update';
    const p = record(params, m);
    return updateNote(ctx.services, {
      noteId: id(p, 'noteId', m),
      fields: strings(p, 'fields', m),
      tags: strings(p, 'tags', m, []),
    });
  },
  'notes.delete': (params, ctx) => {
    const p = record(params, 'notes.delete');
    return deleteNotes(ctx.services, ids(p, 'noteIds', 'notes.delete'));
  },
  'notes.get': (params, ctx) => {
    const p = record(params, 'notes.get');
    return getNote(ctx.services, id(p, 'noteId', 'notes.get'));
  },
  'notes.tags': (params, ctx) => {
    const m = 'notes.tags';
    const p = record(params ?? {}, m);
    const prefix = p.prefix ?? '';
    if (typeof prefix !== 'string')
      throw new RecallError('VALIDATION', `${m}: prefix must be a string`, { field: 'prefix' });
    const limit = p.limit;
    if (limit !== undefined && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1)) {
      throw new RecallError('VALIDATION', `${m}: limit must be a positive integer`, { field: 'limit' });
    }
    return listTags(ctx.services, prefix, limit);
  },
  'notes.renameTag': (params, ctx) => {
    const m = 'notes.renameTag';
    const p = record(params, m);
    return renameTag(ctx.services, tag(p, 'from', m), tag(p, 'to', m));
  },
};
