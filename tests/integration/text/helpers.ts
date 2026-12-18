// Shared set-up for the text import/export integration tests (plan IU-010): a fake-indexeddb
// collection with the stock content, the io methods and a readable dump of notes and cards.
/// <reference types="node" />
import 'fake-indexeddb/auto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { IDBFactory } from 'fake-indexeddb';
import type { Card, CollectionConfig, Deck, Note, Notetype } from '../../../src/domain/model/types';
import { RecallError } from '../../../src/shared/errors';
import type { Progress } from '../../../src/shared/rpc';
import { methods as ioMethods } from '../../../src/worker/rpc/methods/io';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb, openCollection } from '../../../src/worker/services/collection';
import { prepareCollection } from '../../../src/worker/store/migrations';

export const NOW = Date.UTC(2026, 11, 18, 9, 41);
export const FIXTURES = fileURLToPath(new URL('../../fixtures/text/', import.meta.url));

export function servicesFor(name: string): WorkerServices {
  return {
    lock: { state: 'writer', assertWriter: () => undefined },
    activeDatabase: name,
  } as unknown as WorkerServices;
}

export interface TestContext extends MethodContext {
  events: Progress[];
}

/** A context whose throwIfCancelled throws CANCELLED once `cancelWhen` returns true for the last progress event. */
export function contextFor(services: WorkerServices, cancelWhen?: (progress: Progress) => boolean): TestContext {
  const events: Progress[] = [];
  let cancelled = false;
  return {
    services,
    signal: new AbortController().signal,
    events,
    progress(progress) {
      events.push(progress);
      if (cancelWhen?.(progress)) cancelled = true;
    },
    throwIfCancelled() {
      if (cancelled) throw new RecallError('CANCELLED', 'Cancelled');
    },
  };
}

/** A fresh, opened collection (stock content) in a new fake IndexedDB. */
export async function freshCollection(name: string): Promise<WorkerServices> {
  globalThis.indexedDB = new IDBFactory();
  closeCollectionDb();
  (await prepareCollection(name)).close();
  const services = servicesFor(name);
  await openCollection(services, {
    now: () => NOW,
    timezoneOffset: () => -60,
    randomUUID: () => '00000000-0000-4000-8000-000000000001',
  });
  return services;
}

function method(name: 'import.inspect' | 'import.run' | 'export.run') {
  const fn = ioMethods[name];
  if (!fn) throw new Error(`${name} is not registered`);
  return fn;
}

export function inspect(ctx: MethodContext, file: File): Promise<Record<string, unknown>> {
  return Promise.resolve().then(() => method('import.inspect')({ file }, ctx)) as Promise<Record<string, unknown>>;
}

export interface ImportReport {
  kind: 'text';
  counts: {
    rows: number;
    added: number;
    updated: number;
    duplicates: number;
    skipped: number;
    cards: number;
    decksCreated: number;
  };
  skipped: Array<{ line: number; reason: string; expected?: number; actual?: number }>;
  missingMedia: string[];
  warnings: unknown[];
}

export function runImport(ctx: MethodContext, file: File, options: Record<string, unknown>): Promise<ImportReport> {
  return Promise.resolve().then(() =>
    method('import.run')({ kind: 'text', file, options }, ctx),
  ) as Promise<ImportReport>;
}

export function runExport(
  ctx: MethodContext,
  options: Record<string, unknown> = {},
): Promise<{ blob: Blob; fileName: string }> {
  return Promise.resolve().then(() => method('export.run')({ kind: 'text', options }, ctx)) as Promise<{
    blob: Blob;
    fileName: string;
  }>;
}

export function textFile(content: string | Uint8Array, name = 'notes.txt'): File {
  return new File([content as BlobPart], name);
}

export function fixtureFile(name: string): File {
  return new File([readFileSync(FIXTURES + name)], name);
}

export interface Expectation {
  description: string;
  detected: Record<string, unknown> & { previewRows: number };
  options: Record<string, unknown> & { notetype?: string; deck?: string };
  report: ImportReport['counts'];
  decks: string[];
  notes: ReadableNote[];
}

/** DS-01 text fixtures: every file with an expectation file next to it. */
export function textFixtures(): Array<[name: string, expectation: Expectation]> {
  return readdirSync(FIXTURES)
    .filter((name) => !name.endsWith('.json') && !name.endsWith('.md'))
    .sort()
    .map((name) => {
      const base = name.slice(0, name.lastIndexOf('.'));
      const json = readFileSync(`${FIXTURES}${base}.expected.json`, 'utf8');
      return [name, JSON.parse(json) as Expectation];
    });
}

export interface Snapshot {
  config: CollectionConfig;
  notes: Note[];
  cards: Card[];
  decks: Deck[];
  notetypes: Notetype[];
}

export async function snapshot(services: WorkerServices): Promise<Snapshot> {
  const db = await collectionDb(services);
  const config = (await db.get('meta', 'config')) as { value: CollectionConfig };
  return {
    config: config.value,
    notes: (await db.getAll('notes')) as Note[],
    cards: (await db.getAll('cards')) as Card[],
    decks: (await db.getAll('decks')) as Deck[],
    notetypes: (await db.getAll('notetypes')) as Notetype[],
  };
}

export interface ReadableNote {
  notetype: string;
  fields: string[];
  tags: string[];
  cards: Array<{ ord: number; deck: string; due: number }>;
}

/** Notes in id order with names instead of ids. */
export function readable(snap: Snapshot): ReadableNote[] {
  const notetype = new Map(snap.notetypes.map((nt) => [nt.id, nt.name]));
  const deck = new Map(snap.decks.map((d) => [d.id, d.name]));
  return [...snap.notes]
    .sort((a, b) => a.id - b.id)
    .map((note) => ({
      notetype: notetype.get(note.mid) ?? `?${String(note.mid)}`,
      fields: note.fields,
      tags: note.tags,
      cards: snap.cards
        .filter((card) => card.nid === note.id)
        .sort((a, b) => a.ord - b.ord)
        .map((card) => ({ ord: card.ord, deck: deck.get(card.did) ?? `?${String(card.did)}`, due: card.due })),
    }));
}

export function idOfNotetype(snap: Snapshot, name: string): number {
  const found = snap.notetypes.find((nt) => nt.name === name);
  if (!found) throw new Error(`no note type ${name}`);
  return found.id;
}

export function idOfDeck(snap: Snapshot, name: string): number {
  const found = snap.decks.find((d) => d.name === name);
  if (!found) throw new Error(`no deck ${name}`);
  return found.id;
}
