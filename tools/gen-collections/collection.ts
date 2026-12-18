// Seeded generators for the test collections DS-02 (medium, committed) and DS-06 (large, generated
// in CI) of spec §14.2. A dataset is a BackupSource whose records are made one by one, in key
// order, from the seed: nothing holds the records of a store, so DS-06 (2.3M records) streams
// through the real backup writer (src/domain/backup/write.ts, IU-012) in constant memory.
// Free of Node APIs: the tests import it directly.
import type { Manifest } from '../../src/domain/backup/format';
import type { BackupStore } from '../../src/domain/backup/records';
import { streamingSha256 } from '../../src/domain/backup/sha256';
import { writeBackup, type BackupSource, type WriteBackupOptions } from '../../src/domain/backup/write';
import { stockCollection } from '../../src/domain/model/stock';
import type {
  Card,
  CollectionStores,
  Deck,
  NormalDeck,
  Note,
  Notetype,
  Preset,
  RevlogEntry,
} from '../../src/domain/model/types';
import { dayNumber } from '../../src/domain/scheduler/day';
import { rngFor, type Random } from './prng';
import { cloze, guid, html, phrase, word } from './words';

/** Bump when the output for a seed changes on purpose (the committed DS-02 must be regenerated). */
export const GENERATOR_VERSION = 1;

export interface DatasetSpec {
  name: string;
  notes: number;
  /** Exact number of revlog entries. */
  revlog: number;
  /** Note type mix by stock name: weights. */
  notetypes: ReadonlyArray<[name: string, weight: number]>;
  /** Card state mix: weights of STATES. */
  states: Readonly<Record<State, number>>;
}

export type State = 'new' | 'learn' | 'interday' | 'review' | 'relearn' | 'suspended' | 'buried' | 'flagged';
const STATES: readonly State[] = ['new', 'learn', 'interday', 'review', 'relearn', 'suspended', 'buried', 'flagged'];

/** DS-02: 5k notes, 3 presets, subdecks, mixed states, 50k revlog. */
export const DS02: DatasetSpec = {
  name: 'ds02',
  notes: 5000,
  revlog: 50_000,
  notetypes: [
    ['Basic', 60],
    ['Basic (and reversed card)', 25],
    ['Cloze', 15],
  ],
  states: { new: 30, learn: 4, interday: 3, review: 50, relearn: 3, suspended: 4, buried: 2, flagged: 4 },
};

/** DS-06: 100k notes, 200k cards, 2M revlog (every note has two cards). */
export const DS06: DatasetSpec = {
  name: 'ds06',
  notes: 100_000,
  revlog: 2_000_000,
  notetypes: [['Basic (and reversed card)', 1]],
  states: { new: 30, learn: 3, interday: 2, review: 56, relearn: 2, suspended: 3, buried: 1, flagged: 3 },
};

export const DEFAULT_SEED = 20_261_218;

/** 2026-12-18 12:00 UTC: "now" of every dataset (backup time, due dates, revlog before it). */
export const NOW_MS = Date.UTC(2026, 11, 18, 12, 0);
const NOW_S = Math.floor(NOW_MS / 1000);
const TIMEZONE_OFFSET = -60;
const DAY_MS = 86_400_000;

const NOTETYPE_IDS = [1_700_000_000_001, 1_700_000_000_002, 1_700_000_000_003, 1_700_000_000_004, 1_700_000_000_005];
const FIRST_NOTE_ID = 1_710_000_000_000;
const FIRST_CARD_ID = 1_720_000_000_000;
const FIRST_DECK_ID = 1_730_000_000_000;

export const WRITE_OPTIONS: WriteBackupOptions = {
  includeMedia: true,
  nowMs: NOW_MS,
  app: { version: '0.0.0', commit: 'gen-collections' },
};

/** Decks below Default: [name, preset id]. Three levels, so `deck:` searches have subdecks. */
const DECKS: ReadonlyArray<[string, number]> = [
  ['Languages', 2],
  ['Languages::German', 2],
  ['Languages::German::Verbs', 2],
  ['Languages::German::Nouns', 2],
  ['Languages::Spanish', 2],
  ['Science', 3],
  ['Science::Biology', 3],
  ['Science::Biology::Cells', 3],
  ['Science::Chemistry', 3],
  ['History', 1],
];

const TAGS = ['verb', 'noun', 'adjective', 'exam', 'hard', 'chapter::1', 'chapter::2', 'chapter::3', 'source::book'];

interface Plan {
  spec: DatasetSpec;
  seed: number;
  today: number;
  base: ReturnType<typeof stockCollection>;
  decks: Deck[];
  presets: Preset[];
  /** Per note: note type index, deck id and number of cards. */
  noteType: Uint8Array;
  noteDeck: Float64Array;
  noteCards: Uint8Array;
  /** First card index of each note (prefix sums of noteCards). */
  firstCard: Uint32Array;
  cardCount: number;
  /** Per card: state index and number of revlog entries. */
  cardState: Uint8Array;
  cardReviews: Uint16Array;
  maxReviews: number;
  /** Spacing of revlog ids: entry k of reviewed card j has id start + k·stepK + j·stepJ. */
  revlogStart: number;
  stepK: number;
  stepJ: number;
  /** Index of each card among the reviewed (non-new) cards, or −1. */
  reviewedIndex: Int32Array;
}

const notetypeOf = (plan: Plan, i: number): Notetype => {
  const name = plan.spec.notetypes[plan.noteType[i] ?? 0]?.[0];
  const found = plan.base.notetypes.find((n) => n.name === name);
  if (!found) throw new Error(`stock note type ${String(name)} missing`);
  return found;
};

function makeDecks(base: ReturnType<typeof stockCollection>): Deck[] {
  const template = base.decks[0] as NormalDeck;
  const created = DECKS.map(([name, conf], i): NormalDeck => ({
    ...template,
    id: FIRST_DECK_ID + i,
    name,
    nameKey: name.toLowerCase(),
    conf,
    mod: NOW_S - 86_400 * (30 - i),
  }));
  return [template, ...created];
}

function makePresets(base: ReturnType<typeof stockCollection>): Preset[] {
  const stock = base.presets[0];
  if (!stock) throw new Error('stock preset missing');
  return [
    stock,
    {
      ...stock,
      id: 2,
      name: 'Languages',
      new: { ...stock.new, perDay: 30, bury: true },
      rev: { ...stock.rev, perDay: 300 },
    },
    {
      ...stock,
      id: 3,
      name: 'Science',
      new: { ...stock.new, perDay: 10, delays: [1, 10, 60] },
      rev: { ...stock.rev, perDay: 150, bury: true },
      lapse: { ...stock.lapse, leechFails: 6 },
    },
  ];
}

/** Draws the shape of the collection: per-note and per-card numbers only, never whole records. */
function planDataset(spec: DatasetSpec, seed: number): Plan {
  const base = stockCollection({ nowMs: NOW_MS, timezoneOffset: TIMEZONE_OFFSET, notetypeIds: NOTETYPE_IDS });
  const today = dayNumber(base.config, NOW_MS, TIMEZONE_OFFSET);
  const decks = makeDecks(base);
  const deckIds = decks.slice(1).map((d) => d.id);
  const typeWeights = spec.notetypes.map(([, w]) => w);
  const noteType = new Uint8Array(spec.notes);
  const noteDeck = new Float64Array(spec.notes);
  const noteCards = new Uint8Array(spec.notes);
  const firstCard = new Uint32Array(spec.notes);
  let cardCount = 0;
  const partial = { spec, base } as Plan;
  for (let i = 0; i < spec.notes; i += 1) {
    const rng = rngFor(seed, 'note-shape', i);
    noteType[i] = rng.weighted(typeWeights);
    noteDeck[i] = rng.pick(deckIds);
    partial.noteType = noteType;
    const notetype = notetypeOf(partial, i);
    noteCards[i] = notetype.type === 1 ? rng.int(1, 3) : notetype.tmpls.length;
    firstCard[i] = cardCount;
    cardCount += noteCards[i] ?? 0;
  }

  const stateWeights = STATES.map((s) => spec.states[s]);
  const cardState = new Uint8Array(cardCount);
  const reviewedIndex = new Int32Array(cardCount).fill(-1);
  let reviewed = 0;
  for (let j = 0; j < cardCount; j += 1) {
    cardState[j] = rngFor(seed, 'card-state', j).weighted(stateWeights);
    if (STATES[cardState[j] ?? 0] !== 'new' && STATES[cardState[j] ?? 0] !== 'buried') {
      reviewedIndex[j] = reviewed;
      reviewed += 1;
    }
  }
  if (reviewed === 0) throw new Error(`${spec.name}: no reviewed cards to hold the revlog`);

  // Exactly spec.revlog entries: an even share per reviewed card, the remainder to the first ones.
  const cardReviews = new Uint16Array(cardCount);
  const share = Math.floor(spec.revlog / reviewed);
  const extra = spec.revlog % reviewed;
  let maxReviews = 0;
  for (let j = 0; j < cardCount; j += 1) {
    const r = reviewedIndex[j] ?? -1;
    if (r < 0) continue;
    cardReviews[j] = share + (r < extra ? 1 : 0);
    maxReviews = Math.max(maxReviews, cardReviews[j] ?? 0);
  }

  // Entry k of every card falls into its own window of whole days; within a window the cards
  // follow each other one second apart, so ids are unique and grow with (k, card).
  const stepJ = 1000;
  const stepK = Math.ceil((reviewed * stepJ + 1) / DAY_MS) * DAY_MS;
  const revlogStart = NOW_MS - (maxReviews + 1) * stepK;

  return {
    spec,
    seed,
    today,
    base,
    decks,
    presets: makePresets(base),
    noteType,
    noteDeck,
    noteCards,
    firstCard,
    cardCount,
    cardState,
    cardReviews,
    maxReviews,
    revlogStart,
    stepK,
    stepJ,
    reviewedIndex,
  };
}

// ---------------------------------------------------------------------------------------------
// Records.

const EASE_WEIGHTS = [12, 13, 65, 10]; // Again, Hard, Good, Easy on review answers

/** The answers of card j: ease per entry; the first answer is a learning Good. */
function eases(plan: Plan, j: number): number[] {
  const rng = rngFor(plan.seed, 'eases', j);
  const n = plan.cardReviews[j] ?? 0;
  const out: number[] = [];
  for (let k = 0; k < n; k += 1) out.push(k === 0 ? 3 : rng.weighted(EASE_WEIGHTS) + 1);
  return out;
}

/** Entry k of card j from its answers: type, intervals and factor follow a simple SM-2 walk. */
function revlogEntry(plan: Plan, j: number, k: number, answers: readonly number[]): RevlogEntry {
  let ivl = 0;
  let lastIvl = 0;
  let factor = 2500;
  let type: RevlogEntry['type'] = 0;
  let beforeLapse = 1;
  for (let i = 0; i <= k; i += 1) {
    const ease = answers[i] ?? 3;
    lastIvl = ivl;
    if (i === 0) {
      type = 0; // first answer: learning Good, graduates to one day
      ivl = 1;
    } else if (type === 1 && (answers[i - 1] ?? 3) === 1) {
      type = 2; // relearning step after a lapse
      ivl = Math.max(1, Math.round(beforeLapse * 0.5));
    } else {
      type = 1;
      if (ease === 1) {
        factor = Math.max(1300, factor - 200);
        beforeLapse = Math.max(1, lastIvl);
        ivl = -600; // into relearning: 10 minutes, logged as negative seconds
      } else {
        if (ease === 2) factor = Math.max(1300, factor - 150);
        if (ease === 4) factor += 150;
        const mult = ease === 2 ? 1.2 : ease === 4 ? (factor / 1000) * 1.3 : factor / 1000;
        ivl = Math.min(36_500, Math.max(lastIvl + 1, Math.round(Math.max(1, lastIvl) * mult)));
      }
    }
  }
  const rng = rngFor(plan.seed, 'revlog', j, k);
  const reviewed = plan.reviewedIndex[j] ?? 0;
  return {
    id: plan.revlogStart + k * plan.stepK + reviewed * plan.stepJ + rng.int(0, 999),
    cid: FIRST_CARD_ID + j,
    ease: (answers[k] ?? 3) as RevlogEntry['ease'],
    ivl,
    lastIvl,
    factor: type === 0 ? 0 : factor,
    time: rng.int(1500, 15_000),
    type,
  };
}

function makeNote(plan: Plan, i: number): Note {
  const rng = rngFor(plan.seed, 'note', i);
  const notetype = notetypeOf(plan, i);
  const fields =
    notetype.type === 1
      ? [cloze(rng, plan.noteCards[i] ?? 1), rng.float() < 0.3 ? phrase(rng, 1, 4) : '']
      : notetype.flds.map((_, f) => (f === 0 ? word(rng) : html(rng)));
  const tags = rng.float() < 0.6 ? [...new Set([rng.pick(TAGS), ...(rng.float() < 0.3 ? [rng.pick(TAGS)] : [])])] : [];
  // sfld, csum and searchText are derived: not written to backups, rebuilt on restore.
  return {
    id: FIRST_NOTE_ID + i,
    guid: guid(rng, i),
    mid: notetype.id,
    mod: NOW_S - rng.int(0, 400) * 86_400,
    tags: tags.sort(),
    fields,
    sfld: '',
    csum: 0,
    searchText: '',
  };
}

function makeCard(plan: Plan, i: number, ord: number, newPosition: number): Card {
  const j = (plan.firstCard[i] ?? 0) + ord;
  const rng = rngFor(plan.seed, 'card', j);
  const state = STATES[plan.cardState[j] ?? 0] ?? 'new';
  const answers = eases(plan, j);
  const reps = answers.length;
  // A lapse is an Again on a review answer (the entry after it is the relearning step).
  const lapses = answers.filter((e, k) => k > 0 && e === 1 && (answers[k - 1] ?? 3) !== 1).length;
  const ivl = rng.int(1, state === 'flagged' ? 400 : 200);
  const factor = rng.int(13, 30) * 100;
  const base: Card = {
    id: FIRST_CARD_ID + j,
    nid: FIRST_NOTE_ID + i,
    did: plan.noteDeck[i] ?? 1,
    ord,
    mod: NOW_S - rng.int(0, 60) * 86_400,
    type: 2,
    queue: 2,
    due: plan.today + rng.int(-10, 60),
    ivl,
    factor,
    reps,
    lapses,
    left: 0,
    odue: 0,
    odid: 0,
    flags: 0,
  };
  switch (state) {
    case 'new':
      return { ...base, type: 0, queue: 0, due: newPosition, ivl: 0, factor: 0, reps: 0, lapses: 0 };
    case 'buried':
      return { ...base, type: 0, queue: -3, due: newPosition, ivl: 0, factor: 0, reps: 0, lapses: 0 };
    case 'learn':
      return { ...base, type: 1, queue: 1, due: NOW_S + rng.int(60, 3600), ivl: 0, factor: 2500, left: 1001 };
    case 'interday':
      return { ...base, type: 1, queue: 3, due: plan.today + rng.int(0, 2), ivl: 0, factor: 2500, left: 1001 };
    case 'relearn':
      return { ...base, type: 3, queue: 1, due: NOW_S + rng.int(60, 1200), left: 1001, lapses: Math.max(1, lapses) };
    case 'suspended':
      return { ...base, queue: -1 };
    case 'flagged':
      return {
        ...base,
        flags: rng.int(1, 7),
        fsrs: {
          s: Math.round(ivl * 1.1 * 100) / 100,
          d: rng.int(10, 90) / 10,
          dr: 0.9,
          lrt: NOW_S - rng.int(1, 30) * 86_400,
        },
      };
    default:
      return base;
  }
}

// ---------------------------------------------------------------------------------------------
// The backup source.

const CHUNK = 2000;

async function* inChunks<T>(items: Iterable<T>): AsyncIterable<T[]> {
  let chunk: T[] = [];
  for (const item of items) {
    chunk.push(item);
    if (chunk.length >= CHUNK) {
      yield chunk;
      chunk = [];
      await Promise.resolve();
    }
  }
  if (chunk.length > 0) yield chunk;
}

function* notes(plan: Plan): Iterable<Note> {
  for (let i = 0; i < plan.spec.notes; i += 1) yield makeNote(plan, i);
}

function* cards(plan: Plan): Iterable<Card> {
  let position = 0;
  for (let i = 0; i < plan.spec.notes; i += 1) {
    // New cards of a note share one position (BR-062).
    const notePosition = (position += 1);
    for (let ord = 0; ord < (plan.noteCards[i] ?? 0); ord += 1) yield makeCard(plan, i, ord, notePosition);
  }
}

function* revlog(plan: Plan): Iterable<RevlogEntry> {
  // Key order: by answer number k, then by card; answers of each card are computed once per k.
  for (let k = 0; k < plan.maxReviews; k += 1) {
    for (let j = 0; j < plan.cardCount; j += 1) {
      if ((plan.cardReviews[j] ?? 0) <= k) continue;
      yield revlogEntry(plan, j, k, eases(plan, j));
    }
  }
}

export interface Dataset {
  source: BackupSource;
  counts: { notes: number; cards: number; revlog: number; decks: number; presets: number; notetypes: number };
}

/** The dataset of `spec` for `seed` as a backup source. */
export function dataset(spec: DatasetSpec, seed = DEFAULT_SEED): Dataset {
  const plan = planDataset(spec, seed);
  const records = <S extends BackupStore>(store: S): AsyncIterable<ReadonlyArray<CollectionStores[S]>> => {
    const all: Record<BackupStore, () => Iterable<unknown>> = {
      decks: () => plan.decks,
      presets: () => plan.presets,
      notetypes: () => plan.base.notetypes,
      notes: () => notes(plan),
      cards: () => cards(plan),
      revlog: () => revlog(plan),
    };
    return inChunks(all[store]() as Iterable<CollectionStores[S]>);
  };
  const config = { ...plan.base.config, nextPos: plan.spec.notes + 1, curDeck: FIRST_DECK_ID + 1 };
  const idRng = rngFor(seed, 'collection-id', spec.name);
  const hex = (n: number): string => Array.from({ length: n }, () => idRng.int(0, 15).toString(16)).join('');
  return {
    source: {
      meta: () =>
        Promise.resolve({
          config,
          settings: plan.base.settings,
          collectionId: `${hex(8)}-${hex(4)}-4${hex(3)}-8${hex(3)}-${hex(12)}`,
        }),
      records,
      media: () => inChunks([]),
    },
    counts: {
      notes: spec.notes,
      cards: plan.cardCount,
      revlog: spec.revlog,
      decks: plan.decks.length,
      presets: plan.presets.length,
      notetypes: plan.base.notetypes.length,
    },
  };
}

/** Writes the dataset as a backup; `write` receives the bytes of the .recall file in order. */
export async function writeDataset(
  spec: DatasetSpec,
  write: (chunk: Uint8Array) => void,
  seed = DEFAULT_SEED,
): Promise<Manifest> {
  return writeBackup(dataset(spec, seed).source, WRITE_OPTIONS, { createHasher: streamingSha256, write });
}

/** The whole backup in memory (DS-02 and tests). */
export async function datasetBytes(
  spec: DatasetSpec,
  seed = DEFAULT_SEED,
): Promise<{ bytes: Uint8Array; manifest: Manifest }> {
  const chunks: Uint8Array[] = [];
  const manifest = await writeDataset(spec, (chunk) => chunks.push(chunk), seed);
  const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return { bytes, manifest };
}

export type { Random };
