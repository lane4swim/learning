// Deck service (FR-025, FR-026, FR-028, FR-033; API-003, API-004): the deck tree with the counts
// of the queue builder (BR-025), and the deck commands. Names follow §10.5: levels split at "::",
// unique case-insensitively through the `nameKey` index.
import type { IDBPDatabase } from 'idb';
import type { Card, CollectionConfig, Deck, NormalDeck } from '../../domain/model/types';
import type { Counts } from '../../domain/scheduler/queue';
import { RecallError } from '../../shared/errors';
import type { WorkerServices } from '../rpc/types';
import { createReader, createRepo, type Reader, type Repo } from '../store/repo';
import { runCommand } from '../store/tx';
import { collectionDb, deviceEnv } from './collection';
import { loadCounts, QueueReads, type DayEnv } from './queue';

export const DEFAULT_DECK_ID = 1;
const DEFAULT_DECK_NAME = 'Default';
const DEFAULT_PRESET_ID = 1;
const SEPARATOR = '::';

export type DeckNameProblem = 'empty' | 'emptyLevel' | 'spaces' | 'duplicate' | 'ownSubdeck' | 'filteredParent';

function invalidName(reason: DeckNameProblem, message: string): RecallError {
  return new RecallError('VALIDATION', message, { field: 'name', reason });
}

/**
 * §10.5: trims the whole name, then every level must be non-empty and carry no spaces next to a
 * "::". Returns the name in NFC; throws VALIDATION with `details.reason`.
 */
export function parseDeckName(input: string): string {
  const name = input.normalize('NFC').trim();
  if (name === '') throw invalidName('empty', 'A deck name must not be empty');
  const levels = name.split(SEPARATOR);
  if (levels.some((level) => level === '')) throw invalidName('emptyLevel', 'A deck name level must not be empty');
  if (levels.some((level) => level.trim() !== level)) {
    throw invalidName('spaces', 'A deck name must not have spaces around "::"');
  }
  return name;
}

export const deckNameKey = (name: string): string => name.toLowerCase();

function leafName(name: string): string {
  const cut = name.lastIndexOf(SEPARATOR);
  return cut < 0 ? name : name.slice(cut + SEPARATOR.length);
}
const isInside = (key: string, rootKey: string): boolean => key === rootKey || key.startsWith(rootKey + SEPARATOR);

// ---------------------------------------------------------------------------------------------
// Reads

export interface DeckNode {
  id: number;
  /** Full name. */
  name: string;
  /** Last level of the name. */
  label: string;
  dyn: 0 | 1;
  collapsed: boolean;
  /** The deck or one of its subdecks holds a card, in any queue (D-68). */
  hasCards: boolean;
  counts: Counts;
  children: DeckNode[];
}

export interface DeckOverview {
  id: number;
  name: string;
  /** Unsanitised HTML; the UI sanitises it (FR-032). */
  desc: string;
  dyn: 0 | 1;
  /** Preset of a normal deck; null for a filtered deck. */
  presetId: number | null;
  /** The deck or one of its subdecks holds a card, in any queue (D-68). */
  hasCards: boolean;
  counts: Counts;
}

const cardsOfDeck = (did: number) =>
  IDBKeyRange.bound(
    [did, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
    [did, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
  );

function compareNames(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

/** The decks as a forest by "::" levels, sorted by name. A deck whose parent is missing is a root. */
function buildForest<T extends { name: string; children: T[] }>(items: T[]): T[] {
  const byKey = new Map(items.map((item) => [deckNameKey(item.name), item] as const));
  const roots: T[] = [];
  for (const item of [...items].sort((a, b) => compareNames(a.name, b.name))) {
    const key = deckNameKey(item.name);
    const cut = key.lastIndexOf(SEPARATOR);
    const parent = cut < 0 ? undefined : byKey.get(key.slice(0, cut));
    (parent ? parent.children : roots).push(item);
  }
  return roots;
}

function markCards(node: DeckNode, own: ReadonlySet<number>): boolean {
  const children = node.children.map((child) => markCards(child, own));
  node.hasCards = own.has(node.id) || children.some(Boolean);
  return node.hasCards;
}

/**
 * The decks that hold a card themselves, through the `sched` index ([did, queue, due]): one key
 * cursor per deck that stops at the first entry. Counting instead costs seconds on a large
 * collection (D-68, #61).
 */
async function decksWithCards(db: IDBPDatabase, decks: readonly Deck[]): Promise<Set<number>> {
  const index = db.transaction('cards', 'readonly').store.index('sched');
  const first = await Promise.all(decks.map((deck) => index.openKeyCursor(cardsOfDeck(deck.id))));
  return new Set(decks.filter((_, i) => first[i] !== null).map((deck) => deck.id));
}

function envAt(now: number | undefined, env: DayEnv): DayEnv {
  return now === undefined ? env : { now: () => now, timezoneOffset: env.timezoneOffset };
}

/** API-003: the deck tree with each deck's counts (the counts of its study queue, BR-025). */
export async function loadDeckTree(
  services: WorkerServices,
  now?: number,
  env: DayEnv = deviceEnv,
): Promise<DeckNode[]> {
  const db = await collectionDb(services);
  const reader = createReader(db);
  const decks = await reader.getAll('decks');
  const at = envAt(now, env);
  // One set of reads for all decks: a parent's queue needs its children's cards too (#61).
  const reads = new QueueReads(reader);
  const nodes: DeckNode[] = [];
  for (const deck of decks) {
    nodes.push({
      id: deck.id,
      name: deck.name,
      label: leafName(deck.name),
      dyn: deck.dyn,
      collapsed: deck.collapsed ?? false,
      hasCards: false,
      counts: await loadCounts(services, deck.id, at, reads),
      children: [],
    });
  }
  const forest = buildForest(nodes);
  const own = await decksWithCards(db, decks);
  for (const root of forest) markCards(root, own);
  return forest;
}

/** The deck overview (SCR-003, FR-032, FR-033). */
export async function deckOverview(
  services: WorkerServices,
  id: number,
  now?: number,
  env: DayEnv = deviceEnv,
): Promise<DeckOverview> {
  const db = await collectionDb(services);
  const decks = await createReader(db).getAll('decks');
  const deck = decks.find((d) => d.id === id);
  if (!deck) throw new RecallError('NOT_FOUND', `Deck ${String(id)} does not exist`);
  const own = await decksWithCards(
    db,
    decks.filter((d) => isInside(d.nameKey, deck.nameKey)),
  );
  return {
    id: deck.id,
    name: deck.name,
    desc: deck.desc ?? '',
    dyn: deck.dyn,
    presetId: deck.dyn === 0 ? deck.conf : null,
    hasCards: own.size > 0,
    counts: await loadCounts(services, deck.id, envAt(now, env)),
  };
}

// ---------------------------------------------------------------------------------------------
// Commands

const DECK_STORES = ['decks'];

async function requireDeck(repo: Pick<Repo, 'get'>, id: number): Promise<Deck> {
  const deck = await repo.get('decks', id);
  if (!deck) throw new RecallError('NOT_FOUND', `Deck ${String(id)} does not exist`);
  return deck;
}

function newDeck(id: number, name: string): NormalDeck {
  return {
    id,
    name,
    nameKey: deckNameKey(name),
    desc: '',
    mod: 0,
    dyn: 0,
    conf: DEFAULT_PRESET_ID,
    collapsed: false,
    browserCollapsed: false,
    newToday: [0, 0],
    revToday: [0, 0],
    lrnToday: [0, 0],
    timeToday: [0, 0],
    extendNew: 0,
    extendRev: 0,
  };
}

/** The ancestor names of a name, shortest first ("A::B::C" → "A", "A::B"). */
function ancestors(name: string): string[] {
  const levels = name.split(SEPARATOR);
  return levels.slice(1).map((_, i) => levels.slice(0, i + 1).join(SEPARATOR));
}

/** Checks that the ancestors of `name` are not filtered decks and creates the missing ones, as Anki does. */
async function ensureParents(repo: Repo, name: string, nowMs: number): Promise<void> {
  for (const parentName of ancestors(name)) {
    const key = deckNameKey(parentName);
    const existing = (await repo.getAllFromIndex('decks', 'nameKey', key))[0];
    if (existing?.dyn === 1) throw invalidName('filteredParent', 'A filtered deck cannot have subdecks');
    if (!existing) {
      const [id] = await repo.nextIds('decks', nowMs);
      await repo.save('decks', newDeck(id ?? nowMs, parentName), nowMs);
    }
  }
}

/** API-004 decks.create. */
export async function createDeck(services: WorkerServices, input: string, env: DayEnv = deviceEnv): Promise<Deck> {
  const name = parseDeckName(input);
  const nowMs = env.now();
  const db = await collectionDb(services);
  return runCommand(db, DECK_STORES, services.lock, async (tx) => {
    const repo = createRepo(tx);
    const clash = await repo.getAllFromIndex('decks', 'nameKey', deckNameKey(name));
    if (clash.length > 0) throw invalidName('duplicate', `A deck named "${name}" already exists`);
    await ensureParents(repo, name, nowMs);
    const [id] = await repo.nextIds('decks', nowMs);
    return repo.save('decks', newDeck(id ?? nowMs, name), nowMs);
  });
}

/** API-004 decks.rename: renames the deck and its subdecks; a new path moves them (FR-026). */
export async function renameDeck(
  services: WorkerServices,
  id: number,
  input: string,
  env: DayEnv = deviceEnv,
): Promise<Deck> {
  const name = parseDeckName(input);
  const nowMs = env.now();
  const db = await collectionDb(services);
  return runCommand(db, DECK_STORES, services.lock, async (tx) => {
    const repo = createRepo(tx);
    const deck = await requireDeck(repo, id);
    const oldKey = deck.nameKey;
    const newKey = deckNameKey(name);
    if (newKey !== oldKey && isInside(newKey, oldKey)) {
      throw invalidName('ownSubdeck', 'A deck cannot be moved into its own subdeck');
    }
    const all = await repo.getAll('decks');
    const moved = all.filter((d) => isInside(d.nameKey, oldKey));
    const movedKeys = new Set(moved.map((d) => d.nameKey));
    const renamed = moved.map((d) => {
      const newName = name + d.name.slice(deck.name.length);
      return { ...d, name: newName, nameKey: deckNameKey(newName) };
    });
    const others = new Set(all.filter((d) => !movedKeys.has(d.nameKey)).map((d) => d.nameKey));
    const clash = renamed.find((d) => others.has(d.nameKey));
    if (clash) throw invalidName('duplicate', `A deck named "${clash.name}" already exists`);
    // New parents get ids above every existing deck; then the old keys are freed (unique index).
    await ensureParents(repo, name, nowMs);
    for (const d of moved) await repo.delete('decks', d.id);
    let result: Deck = deck;
    for (const d of renamed) {
      const saved = await repo.save('decks', d, nowMs);
      if (d.id === id) result = saved;
    }
    return result;
  });
}

/** API-004 decks.reparent (FR-027 helper): moves a deck under `parentId`, or to the top level. */
export async function reparentDeck(
  services: WorkerServices,
  id: number,
  parentId: number | null,
  env: DayEnv = deviceEnv,
): Promise<Deck> {
  const reader = createReader(await collectionDb(services));
  const deck = await requireDeck(reader, id);
  const leaf = leafName(deck.name);
  if (parentId === null) return renameDeck(services, id, leaf, env);
  const parent = await requireDeck(reader, parentId);
  return renameDeck(services, id, parent.name + SEPARATOR + leaf, env);
}

/** FR-028: stores the collapse state of a deck. */
export async function setDeckCollapsed(
  services: WorkerServices,
  id: number,
  collapsed: boolean,
  env: DayEnv = deviceEnv,
): Promise<Deck> {
  const nowMs = env.now();
  const db = await collectionDb(services);
  return runCommand(db, DECK_STORES, services.lock, async (tx) => {
    const repo = createRepo(tx);
    const deck = await requireDeck(repo, id);
    return repo.save('decks', { ...deck, collapsed }, nowMs);
  });
}

export interface DeletionCount {
  /** Cards that are deleted. */
  cards: number;
  /** Decks that are removed (the Default deck is kept, so it does not count). */
  decks: number;
}

interface DeletionPlan {
  removed: Deck[];
  keepDefault: Deck | undefined;
  /** Cards to delete: in a removed normal deck, or in a filtered deck with such a home deck. */
  doomed: Card[];
  /** Cards of removed filtered decks whose home deck stays: they go home. */
  returning: Card[];
}

async function planDeletion(reader: Reader, id: number): Promise<DeletionPlan> {
  const root = await requireDeck(reader, id);
  const decks = await reader.getAll('decks');
  const inside = decks.filter((d) => isInside(d.nameKey, root.nameKey));
  const normalIds = new Set(inside.filter((d) => d.dyn === 0).map((d) => d.id));
  const insideIds = new Set(inside.map((d) => d.id));
  const doomed: Card[] = [];
  const returning: Card[] = [];
  for (const deck of inside.filter((d) => d.dyn === 0)) {
    doomed.push(...(await reader.getAllFromIndex('cards', 'sched', cardsOfDeck(deck.id))));
  }
  for (const deck of decks.filter((d) => d.dyn === 1)) {
    for (const c of await reader.getAllFromIndex('cards', 'sched', cardsOfDeck(deck.id))) {
      if (normalIds.has(c.odid)) doomed.push(c);
      else if (insideIds.has(deck.id)) returning.push(c);
    }
  }
  return {
    removed: inside.filter((d) => d.id !== DEFAULT_DECK_ID),
    keepDefault: inside.find((d) => d.id === DEFAULT_DECK_ID),
    doomed,
    returning,
  };
}

/** What decks.delete would delete, for the confirmation (FR-026). */
export async function deckDeletionInfo(services: WorkerServices, id: number): Promise<DeletionCount> {
  const plan = await planDeletion(createReader(await collectionDb(services)), id);
  return { cards: plan.doomed.length, decks: plan.removed.length };
}

/** A card leaves its filtered deck (Anki: restore the home deck, due and queue). */
function returnHome(card: Card): Card {
  const due = card.odue !== 0 ? card.odue : card.due;
  const restored: Card = { ...card, did: card.odid, odid: 0, odue: 0, due };
  if (card.queue >= 0) {
    restored.queue = card.type === 0 ? 0 : card.type === 2 ? 2 : due > 1_000_000_000 ? 1 : 3;
  }
  return restored;
}

/**
 * API-004 decks.delete, one command (FR-026): removes the deck and its subdecks, deletes their
 * cards and the notes left without cards; filtered decks return their cards home. The Default
 * deck (id 1) is never removed: it is emptied and named "Default" again, as Anki does.
 */
export async function deleteDeck(
  services: WorkerServices,
  id: number,
  env: DayEnv = deviceEnv,
): Promise<DeletionCount> {
  const nowMs = env.now();
  const db = await collectionDb(services);
  return runCommand(db, ['decks', 'cards', 'notes', 'meta'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    const plan = await planDeletion(repo, id);
    const removedIds = new Set(plan.removed.map((d) => d.id));
    const noteIds = new Set<number>();
    for (const c of plan.doomed) {
      await repo.delete('cards', c.id);
      noteIds.add(c.nid);
    }
    for (const nid of noteIds) {
      if ((await repo.getAllFromIndex('cards', 'nid', nid, 1)).length === 0) {
        await repo.delete('notes', nid);
      }
    }
    for (const c of plan.returning) await repo.save('cards', returnHome(c), nowMs);
    for (const deck of plan.removed) await repo.delete('decks', deck.id);
    if (plan.keepDefault && plan.keepDefault.name !== DEFAULT_DECK_NAME) {
      const key = deckNameKey(DEFAULT_DECK_NAME);
      const taken = (await repo.getAllFromIndex('decks', 'nameKey', key)).some((d) => d.id !== DEFAULT_DECK_ID);
      if (!taken) {
        await repo.save('decks', { ...plan.keepDefault, name: DEFAULT_DECK_NAME, nameKey: key }, nowMs);
      }
    }
    const meta = (await repo.get('meta', 'config')) as { key: 'config'; value: CollectionConfig } | undefined;
    if (meta && removedIds.has(meta.value.curDeck)) {
      await repo.put('meta', { key: 'config', value: { ...meta.value, curDeck: DEFAULT_DECK_ID } });
    }
    return { cards: plan.doomed.length, decks: plan.removed.length };
  });
}
