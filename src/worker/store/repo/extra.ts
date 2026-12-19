// BR-063: fields unknown to this version are kept under `extra` and written back unchanged.
import type { CollectionStores, StoreName } from '../../../domain/model/types';

/** Top-level keys this version understands, per store (§8.4.2, Appendix F.2). Everything else goes to `extra`. */
export const KNOWN_KEYS: { readonly [S in StoreName]: readonly string[] } = {
  meta: ['key', 'value'],
  decks: [
    'id',
    'name',
    'nameKey',
    'desc',
    'mod',
    'dyn',
    'conf',
    'collapsed',
    'browserCollapsed',
    'extendNew',
    'extendRev',
    'newToday',
    'revToday',
    'lrnToday',
    'timeToday',
    'terms',
    'resched',
    'delays',
  ],
  presets: [
    'id',
    'name',
    'mod',
    'new',
    'rev',
    'lapse',
    'maxTaken',
    'timer',
    'autoplay',
    'replayq',
    'buryInterdayLearning',
    'newMix',
    'interdayLearningMix',
    'newSortOrder',
    'newGatherPriority',
    'reviewOrder',
    'fsrsParams6',
    'fsrsParams5',
    'fsrsWeights',
    'desiredRetention',
  ],
  notetypes: [
    'id',
    'name',
    'type',
    'mod',
    'sortf',
    'did',
    'css',
    'latexPre',
    'latexPost',
    'latexsvg',
    'req',
    'tags',
    'vers',
    'flds',
    'tmpls',
  ],
  notes: ['id', 'guid', 'mid', 'mod', 'tags', 'fields', 'sfld', 'csum', 'searchText'],
  cards: [
    'id',
    'nid',
    'did',
    'ord',
    'mod',
    'type',
    'queue',
    'due',
    'ivl',
    'factor',
    'reps',
    'lapses',
    'left',
    'odue',
    'odid',
    'flags',
    'fsrs',
    'originalPosition',
  ],
  revlog: ['id', 'cid', 'ease', 'ivl', 'lastIvl', 'factor', 'time', 'type'],
  dailyStats: [
    'day',
    'did',
    'count',
    'timeMs',
    'byType',
    'again',
    'youngCorrect',
    'youngTotal',
    'matureCorrect',
    'matureTotal',
    'introduced',
  ],
  media: ['name', 'blob', 'sha1', 'size', 'mtime'],
  undo: ['seq', 'label', 'ops', 'created'],
};

/** Sync bookkeeping Recall never stores (FR-004). */
const DROPPED = new Set(['usn']);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Turns a raw object (e.g. a backup line) into a record of `store`: known keys stay, `usn` is
 * dropped, every other key is moved to `extra` (merged with an `extra` the object already has).
 * Shapes of known keys are validated by the importers, not here.
 */
export function splitExtra<S extends StoreName>(store: S, raw: Record<string, unknown>): CollectionStores[S] {
  const known = new Set(KNOWN_KEYS[store]);
  const record: Record<string, unknown> = {};
  const extra: Record<string, unknown> = isObject(raw.extra) ? { ...raw.extra } : {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === 'extra' || DROPPED.has(key)) continue;
    if (known.has(key)) record[key] = value;
    else extra[key] = value;
  }
  if (Object.keys(extra).length > 0) record.extra = extra;
  return record as CollectionStores[S];
}

/** The inverse of splitExtra for writers (e.g. backups): `extra` fields return to the top level. */
export function joinExtra(record: object | undefined): Record<string, unknown> {
  if (!record) return {};
  const { extra, ...rest } = record as Record<string, unknown>;
  return isObject(extra) ? { ...extra, ...rest } : rest;
}

/** Removes fields Recall never writes (`usn`), wherever the record came from. */
export function withoutDropped<T extends object>(record: T): T {
  if (!Object.keys(record).some((key) => DROPPED.has(key))) return record;
  const copy: Record<string, unknown> = { ...(record as Record<string, unknown>) };
  for (const key of DROPPED) Reflect.deleteProperty(copy, key);
  return copy as T;
}
