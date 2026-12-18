// DS-02 under fake-indexeddb for the search tests (TC-100, TC-191): restored from the committed
// backup through import.run, then read back as plain records for the oracles.
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import type { IDBPDatabase } from 'idb';
import type { Card, CollectionConfig, Deck, Note, Notetype, RevlogEntry } from '../../../src/domain/model/types';
import { dayNumber } from '../../../src/domain/scheduler/day';
import type { WorkerServices } from '../../../src/worker/rpc/types';
import { collectionDb } from '../../../src/worker/services/collection';
import { NOW_MS } from '../../../tools/gen-collections/collection';
import { call, ctxFor, fileOf, newProfile } from '../../integration/restore/helpers';

/** The generator's timezone (minutes west of UTC). */
export const DS02_OFFSET = -60;

export interface Ds02 {
  services: WorkerServices;
  db: IDBPDatabase;
  cards: Card[];
  notes: Map<number, Note>;
  decks: Map<number, Deck>;
  notetypes: Map<number, Notetype>;
  revlog: RevlogEntry[];
  config: CollectionConfig;
  today: number;
  nowMs: number;
}

export async function loadDs02(): Promise<Ds02> {
  const profile = await newProfile(NOW_MS);
  const bytes = new Uint8Array(readFileSync('tests/fixtures/ds02/ds02.recall'));
  await call('import.run', { kind: 'backup', file: fileOf(bytes) }, ctxFor(profile.services));
  const db = await collectionDb(profile.services);
  const config = ((await db.get('meta', 'config')) as { value: CollectionConfig }).value;
  return {
    services: profile.services,
    db,
    cards: (await db.getAll('cards')) as Card[],
    notes: new Map(((await db.getAll('notes')) as Note[]).map((n) => [n.id, n])),
    decks: new Map(((await db.getAll('decks')) as Deck[]).map((d) => [d.id, d])),
    notetypes: new Map(((await db.getAll('notetypes')) as Notetype[]).map((m) => [m.id, m])),
    revlog: (await db.getAll('revlog')) as RevlogEntry[],
    config,
    today: dayNumber(config, NOW_MS, DS02_OFFSET),
    nowMs: NOW_MS,
  };
}
