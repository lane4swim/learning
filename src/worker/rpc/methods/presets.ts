// Deck-options presets (API-005): presets.list → [{id, name, decks[]}]; presets.get {presetId} →
// {preset, decks[], fsrs}; presets.save {preset} → {preset, warnings[]} (BR-040 errors are
// VALIDATION with details {field, errors[], warnings[]}); presets.clone {presetId?, name} → preset
// (without presetId: the stock defaults); presets.delete {presetId} → {decksMoved};
// presets.assign {presetId, deckIds[]} → {changed}; presets.setFsrs {enabled} → {fsrs}.
import type { Preset } from '../../../domain/model/types';
import { RecallError } from '../../../shared/errors';
import {
  assignPreset,
  clonePreset,
  deletePreset,
  getPreset,
  listPresets,
  savePreset,
  setFsrs,
} from '../../services/presets';
import type { MethodTable } from '../types';

type Params = Record<string, unknown>;

const isRecord = (value: unknown): value is Params =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function record(params: unknown, method: string): Params {
  if (!isRecord(params)) throw new RecallError('VALIDATION', `${method} expects an object parameter`);
  return params;
}

function id(p: Params, key: string, method: string): number {
  const value = p[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new RecallError('VALIDATION', `${method}: ${key} must be an integer`, { field: key });
  }
  return value;
}

const numbers = (value: unknown): boolean => Array.isArray(value) && value.every((v) => typeof v === 'number');

/** The fields BR-040 reads and the types the scheduler relies on; the rest passes through. */
function preset(value: unknown): Preset {
  const bad = (field: string): never => {
    throw new RecallError('VALIDATION', `presets.save: ${field} has the wrong type`, { field });
  };
  if (!isRecord(value)) return bad('preset');
  const { new: n, rev, lapse } = value;
  if (typeof value.id !== 'number') bad('id');
  if (typeof value.name !== 'string') bad('name');
  if (!isRecord(n) || !numbers(n.delays) || !numbers(n.ints) || (n.ints as unknown[]).length !== 3) bad('new');
  if (!isRecord(rev) || !isRecord(lapse) || !numbers(lapse.delays)) bad(isRecord(rev) ? 'lapse' : 'rev');
  const sections = { new: n as Params, rev: rev as Params, lapse: lapse as Params };
  const numeric: Array<[keyof typeof sections, string]> = [
    ['new', 'initialFactor'],
    ['new', 'perDay'],
    ['new', 'order'],
    ['rev', 'perDay'],
    ['rev', 'ease4'],
    ['rev', 'ivlFct'],
    ['rev', 'maxIvl'],
    ['rev', 'hardFactor'],
    ['lapse', 'mult'],
    ['lapse', 'minInt'],
    ['lapse', 'leechFails'],
    ['lapse', 'leechAction'],
  ];
  for (const [section, key] of numeric) if (typeof sections[section][key] !== 'number') bad(`${section}.${key}`);
  for (const [section, key] of [
    ['new', 'bury'],
    ['rev', 'bury'],
  ] as const) {
    if (typeof sections[section][key] !== 'boolean') bad(`${section}.${key}`);
  }
  for (const key of ['maxTaken', 'timer', 'desiredRetention']) if (typeof value[key] !== 'number') bad(key);
  for (const key of ['autoplay', 'replayq', 'buryInterdayLearning']) if (typeof value[key] !== 'boolean') bad(key);
  for (const key of ['newMix', 'interdayLearningMix', 'newSortOrder', 'newGatherPriority', 'reviewOrder']) {
    if (value[key] !== undefined && typeof value[key] !== 'number') bad(key);
  }
  for (const key of ['fsrsParams6', 'fsrsParams5', 'fsrsWeights']) {
    if (value[key] !== undefined && !numbers(value[key])) bad(key);
  }
  return value as unknown as Preset;
}

export const methods: MethodTable = {
  'presets.list': (_params, ctx) => listPresets(ctx.services),
  'presets.get': (params, ctx) => getPreset(ctx.services, id(record(params, 'presets.get'), 'presetId', 'presets.get')),
  'presets.save': (params, ctx) => savePreset(ctx.services, preset(record(params, 'presets.save').preset)),
  'presets.clone': (params, ctx) => {
    const p = record(params, 'presets.clone');
    if (typeof p.name !== 'string')
      throw new RecallError('VALIDATION', 'presets.clone: name must be a string', { field: 'name' });
    const source = p.presetId === undefined ? undefined : id(p, 'presetId', 'presets.clone');
    return clonePreset(ctx.services, source, p.name);
  },
  'presets.delete': (params, ctx) =>
    deletePreset(ctx.services, id(record(params, 'presets.delete'), 'presetId', 'presets.delete')),
  'presets.assign': (params, ctx) => {
    const p = record(params, 'presets.assign');
    const presetId = id(p, 'presetId', 'presets.assign');
    const deckIds = p.deckIds;
    if (
      !Array.isArray(deckIds) ||
      !deckIds.every((v): v is number => typeof v === 'number' && Number.isSafeInteger(v))
    ) {
      throw new RecallError('VALIDATION', 'presets.assign: deckIds must be an array of integers', { field: 'deckIds' });
    }
    return assignPreset(ctx.services, presetId, deckIds);
  },
  'presets.setFsrs': (params, ctx) => {
    const enabled = record(params, 'presets.setFsrs').enabled;
    if (typeof enabled !== 'boolean') {
      throw new RecallError('VALIDATION', 'presets.setFsrs: enabled must be a boolean', { field: 'enabled' });
    }
    return setFsrs(ctx.services, enabled);
  },
};
