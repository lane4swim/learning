// Deck-options presets (API-005; FR-029, FR-030). Every write is one command over presets, decks,
// the config record and the undo store (§8.4.3 rule 1, §11.3); a command that changes nothing
// writes no undo entry (D-45). FSRS is collection-wide (config.fsrs); switching it on is followed
// by fsrs.computeStates from the screen (API-022).
import { DEFAULT_PRESET_ID, stockCollection } from '../../domain/model/stock';
import type { CollectionConfig, Deck, NormalDeck, Preset } from '../../domain/model/types';
import { validatePreset, type OptionIssue } from '../../domain/scheduler/validateOptions';
import { RecallError } from '../../shared/errors';
import type { WorkerServices } from '../rpc/types';
import { createReader, createRepo, type Reader, type Repo } from '../store/repo';
import { runCommand } from '../store/tx';
import { collectionDb, deviceEnv, type CollectionEnv } from './collection';
import { createUndoLog } from './undoLog';

type PresetsEnv = Pick<CollectionEnv, 'now'>;

export interface DeckRef {
  id: number;
  name: string;
}

export interface PresetSummary {
  id: number;
  name: string;
  /** The normal decks that use the preset, by name. */
  decks: DeckRef[];
}

export interface PresetDetails {
  preset: Preset;
  /** Every normal deck with its preset, by name (for the "Used by" list). */
  decks: Array<DeckRef & { presetId: number }>;
  /** config.fsrs, the collection-wide FSRS switch. */
  fsrs: boolean;
}

export interface SaveResult {
  preset: Preset;
  warnings: OptionIssue[];
}

const isNormal = (deck: Deck): deck is NormalDeck => deck.dyn === 0;
const byName = (a: { name: string }, b: { name: string }): number => {
  const x = a.name.toLowerCase();
  const y = b.name.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
};

async function requirePreset(reader: Pick<Reader, 'get'>, id: number): Promise<Preset> {
  const preset = await reader.get('presets', id);
  if (!preset) throw new RecallError('NOT_FOUND', `Preset ${String(id)} does not exist`);
  return preset;
}

async function normalDecks(reader: Pick<Reader, 'getAll'>): Promise<NormalDeck[]> {
  return (await reader.getAll('decks')).filter(isNormal).sort(byName);
}

/** presets.list: every preset with the decks that use it, by name. */
export async function listPresets(services: WorkerServices): Promise<PresetSummary[]> {
  const reader = createReader(await collectionDb(services));
  const [presets, decks] = await Promise.all([reader.getAll('presets'), normalDecks(reader)]);
  return presets.sort(byName).map((preset) => ({
    id: preset.id,
    name: preset.name,
    decks: decks.filter((deck) => deck.conf === preset.id).map(({ id, name }) => ({ id, name })),
  }));
}

/** presets.get */
export async function getPreset(services: WorkerServices, presetId: number): Promise<PresetDetails> {
  const reader = createReader(await collectionDb(services));
  const preset = await requirePreset(reader, presetId);
  const decks = await normalDecks(reader);
  const config = (await reader.get('meta', 'config'))?.value as CollectionConfig | undefined;
  return {
    preset,
    decks: decks.map(({ id, name, conf }) => ({ id, name, presetId: conf })),
    fsrs: config?.fsrs === true,
  };
}

/** presets.save: validates per BR-040; errors are VALIDATION with `{field, errors, warnings}`. */
export async function savePreset(
  services: WorkerServices,
  preset: Preset,
  env: PresetsEnv = deviceEnv,
): Promise<SaveResult> {
  const { errors, warnings } = validatePreset(preset);
  const first = errors[0];
  if (first) {
    throw new RecallError('VALIDATION', 'Some options are invalid', { field: first.field, errors, warnings });
  }
  const db = await collectionDb(services);
  const nowMs = env.now();
  return runCommand(db, ['presets', 'undo'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    const stored = await requirePreset(repo, preset.id);
    const undo = createUndoLog();
    undo.before('presets', stored.id, stored);
    const saved = await repo.save('presets', { ...preset, name: preset.name.trim() }, nowMs);
    await undo.commit(repo, 'presets.save', nowMs, { presetId: stored.id });
    return { preset: saved, warnings };
  });
}

/** The stock values of a new preset (F.2.3), as FR-002 creates the Default preset. */
function defaultPreset(nowMs: number): Preset {
  const [preset] = stockCollection({ nowMs, timezoneOffset: 0, notetypeIds: [1, 2, 3, 4, 5] }).presets;
  if (!preset) throw new RecallError('INTERNAL', 'No stock preset');
  return preset;
}

/** presets.clone: a copy of `presetId`, or of the stock defaults when it is absent ("Add"). */
export async function clonePreset(
  services: WorkerServices,
  source: number | undefined,
  name: string,
  env: PresetsEnv = deviceEnv,
): Promise<Preset> {
  if (name.trim() === '') throw new RecallError('VALIDATION', 'The name is empty', { field: 'name' });
  const db = await collectionDb(services);
  const nowMs = env.now();
  return runCommand(db, ['presets', 'undo'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    const base = source === undefined ? defaultPreset(nowMs) : await requirePreset(repo, source);
    const [id = nowMs] = await repo.nextIds('presets', nowMs);
    const undo = createUndoLog();
    undo.before('presets', id, null);
    const copy = await repo.save('presets', { ...structuredClone(base), id, name: name.trim() }, nowMs);
    await undo.commit(repo, 'presets.clone', nowMs, { presetId: id });
    return copy;
  });
}

async function requireNormalDeck(repo: Repo, id: number): Promise<NormalDeck> {
  const deck = await repo.get('decks', id);
  if (!deck) throw new RecallError('NOT_FOUND', `Deck ${String(id)} does not exist`);
  if (!isNormal(deck))
    throw new RecallError('VALIDATION', 'A filtered deck has no options preset', { field: 'deckIds' });
  return deck;
}

/** presets.delete: the preset's decks move to the default preset, which cannot be deleted. */
export async function deletePreset(
  services: WorkerServices,
  presetId: number,
  env: PresetsEnv = deviceEnv,
): Promise<{ decksMoved: number }> {
  if (presetId === DEFAULT_PRESET_ID) {
    throw new RecallError('VALIDATION', 'The default preset cannot be deleted', { field: 'presetId' });
  }
  const db = await collectionDb(services);
  const nowMs = env.now();
  return runCommand(db, ['presets', 'decks', 'undo'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    const preset = await requirePreset(repo, presetId);
    const undo = createUndoLog();
    let decksMoved = 0;
    for (const deck of (await repo.getAll('decks')).filter(isNormal)) {
      if (deck.conf !== presetId) continue;
      undo.before('decks', deck.id, deck);
      await repo.save('decks', { ...deck, conf: DEFAULT_PRESET_ID }, nowMs);
      decksMoved += 1;
    }
    undo.before('presets', preset.id, preset);
    await repo.delete('presets', preset.id);
    await undo.commit(repo, 'presets.delete', nowMs, { presetId });
    return { decksMoved };
  });
}

/** presets.assign: the decks use the preset from now on (FR-029). */
export async function assignPreset(
  services: WorkerServices,
  presetId: number,
  deckIds: readonly number[],
  env: PresetsEnv = deviceEnv,
): Promise<{ changed: number }> {
  const db = await collectionDb(services);
  const nowMs = env.now();
  return runCommand(db, ['presets', 'decks', 'undo'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    await requirePreset(repo, presetId);
    const undo = createUndoLog();
    const decks = [];
    for (const id of new Set(deckIds)) decks.push(await requireNormalDeck(repo, id));
    let changed = 0;
    for (const deck of decks) {
      if (deck.conf === presetId) continue;
      undo.before('decks', deck.id, deck);
      await repo.save('decks', { ...deck, conf: presetId }, nowMs);
      changed += 1;
    }
    if (changed > 0) await undo.commit(repo, 'presets.assign', nowMs, { presetId });
    return { changed };
  });
}

/** presets.setFsrs: the collection-wide FSRS switch (config.fsrs). */
export async function setFsrs(
  services: WorkerServices,
  enabled: boolean,
  env: PresetsEnv = deviceEnv,
): Promise<{ fsrs: boolean }> {
  const db = await collectionDb(services);
  const nowMs = env.now();
  return runCommand(db, ['meta', 'undo'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    const record = await repo.get('meta', 'config');
    if (!record) throw new RecallError('NOT_FOUND', 'The collection has no config record');
    const config = record.value as CollectionConfig;
    if (config.fsrs !== enabled) {
      const undo = createUndoLog();
      undo.before('meta', 'config', record);
      await repo.put('meta', { ...record, value: { ...config, fsrs: enabled } });
      await undo.commit(repo, 'presets.setFsrs', nowMs);
    }
    return { fsrs: enabled };
  });
}
