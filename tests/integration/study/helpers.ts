// Shared setup for the study integration tests (plan IU-024): a fresh collection under
// fake-indexeddb, builders for decks, presets, notes and cards, and a clock the tests move.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { Card, CollectionConfig, Deck, Note, Notetype, Preset } from '../../../src/domain/model/types';
import { dayNumber } from '../../../src/domain/scheduler/day';
import type { WorkerServices } from '../../../src/worker/rpc/types';
import { collectionDb, openCollection } from '../../../src/worker/services/collection';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { createReader, createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';
import { card, deck, preset, type CardKind, type PresetSpec } from '../../scenarios/queue/fixtures';

export const CREATED = Date.UTC(2027, 0, 10, 12, 0, 0);
/** Twenty days later at noon UTC (offset 0, rollover 04:00). */
export const NOON = CREATED + 20 * 86_400_000;

export const STORES = ['cards', 'revlog', 'dailyStats', 'decks', 'notes', 'undo'] as const;

export function servicesFor(name: string): WorkerServices {
  return {
    lock: { state: 'writer', assertWriter: () => undefined },
    activeDatabase: name,
  } as unknown as WorkerServices;
}

/** A clock the test moves; offset 0 (UTC). */
export function clock(start: number) {
  let now = start;
  return {
    env: { now: () => now, timezoneOffset: () => 0 },
    set(value: number) {
      now = value;
    },
    get now() {
      return now;
    },
  };
}

export async function freshCollection(services: WorkerServices): Promise<void> {
  globalThis.indexedDB = new IDBFactory();
  (await prepareCollection(services.activeDatabase ?? '')).close();
  await openCollection(services, { now: () => CREATED, timezoneOffset: () => 0, randomUUID: () => 'id' });
}

export async function config(services: WorkerServices): Promise<CollectionConfig> {
  const db = await collectionDb(services);
  return ((await db.get('meta', 'config')) as { value: CollectionConfig }).value;
}

export async function dayAt(services: WorkerServices, nowMs: number): Promise<number> {
  return dayNumber(await config(services), nowMs, 0);
}

export async function notetype(services: WorkerServices, name: string): Promise<Notetype> {
  const types = await createReader(await collectionDb(services)).getAll('notetypes');
  const found = types.find((t) => t.name === name);
  if (!found) throw new Error(`stock note type ${name} missing`);
  return found;
}

export function note(id: number, mid: number, fields: string[], tags: string[] = []): Note {
  return { id, guid: `g${String(id)}`, mid, mod: 0, tags, fields, sfld: fields[0] ?? '', csum: 0, searchText: '' };
}

/** A deck whose today counters are on `today`. */
export function deckOn(today: number, id: number, name: string, conf: number): Deck {
  const d = deck(id, name, conf);
  return { ...d, newToday: [today, 0], revToday: [today, 0], lrnToday: [today, 0], timeToday: [today, 0] };
}

export function presetWith(id: number, spec: PresetSpec, change: (p: Preset) => void = () => undefined): Preset {
  const p = preset(id, spec);
  change(p);
  return p;
}

export function cardOf(id: number, nid: number, did: number, kind: CardKind, due: number, change: Partial<Card> = {}) {
  return card(id, did, kind, due, { nid, ...change });
}

export async function seed(
  services: WorkerServices,
  data: { decks?: Deck[]; presets?: Preset[]; cards?: Card[]; notes?: Note[]; config?: Partial<CollectionConfig> },
): Promise<void> {
  const db = await collectionDb(services);
  const current = await config(services);
  await runCommand(db, ['decks', 'presets', 'cards', 'notes', 'meta'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    for (const d of data.decks ?? []) await repo.put('decks', d);
    for (const p of data.presets ?? []) await repo.put('presets', p);
    for (const c of data.cards ?? []) await repo.put('cards', c);
    for (const n of data.notes ?? []) await repo.put('notes', n);
    if (data.config) await repo.put('meta', { key: 'config', value: { ...current, ...data.config } });
  });
}

export async function snapshot(services: WorkerServices): Promise<Record<string, unknown[]>> {
  const reader = createReader(await collectionDb(services));
  const result: Record<string, unknown[]> = {};
  for (const store of STORES) result[store] = await reader.getAll(store);
  return result;
}

export async function getCard(services: WorkerServices, id: number): Promise<Card | undefined> {
  return createReader(await collectionDb(services)).get('cards', id);
}
