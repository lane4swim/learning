// Record shapes of spec §8.4.2. Collection config, decks, presets and note types use the JSON
// shapes of Appendix F.2 (Anki schema 11) without usn. Every record may carry `extra` with
// fields unknown to this version, written back unchanged (BR-063).

/** Unknown fields, kept verbatim (BR-063). */
export type Extra = Record<string, unknown>;

interface WithExtra {
  extra?: Extra;
}

/** A record key as stored in the collection database (no browser types in src/domain). */
export type RecordKey = number | string | Array<number | string>;

/** Anki's `[dayNumber, count]` pairs on decks (F.2.2). */
export type DayCount = [day: number, count: number];

/** F.2.1 `col.conf` (selection); stored in `meta` under key `config`. */
export interface CollectionConfig extends WithExtra {
  /** Creation time, epoch seconds, at the rollover hour of the creation day (BR-010; spec v0.11 §8.4.2, F.2.1). */
  crt: number;
  curDeck: number;
  activeDecks: number[];
  curModel: number;
  nextPos: number;
  sortType: string;
  sortBackwards: boolean;
  schedVer: number;
  sched2021: boolean;
  rollover: number;
  collapseTime: number;
  timeLim: number;
  estTimes: boolean;
  dueCounts: boolean;
  addToCur: boolean;
  dayLearnFirst: boolean;
  newSpread: number;
  fsrs: boolean;
  creationOffset?: number;
  localOffset?: number;
}

/** App preferences (ENT-Settings); stored in `meta` under key `settings`. Its fields are defined by IU-052. */
export type Settings = Record<string, unknown>;

interface DeckBase extends WithExtra {
  id: number;
  /** Full name, levels separated by "::". */
  name: string;
  /** Lower-cased full name; unique index (§8.4.1). */
  nameKey: string;
  desc?: string;
  mod: number;
  collapsed?: boolean;
  browserCollapsed?: boolean;
  newToday?: DayCount;
  revToday?: DayCount;
  lrnToday?: DayCount;
  timeToday?: DayCount;
}

/** F.2.2 normal deck. */
export interface NormalDeck extends DeckBase {
  dyn: 0;
  /** Preset id. */
  conf: number;
  extendNew?: number;
  extendRev?: number;
}

/** F.2.2 filtered deck: `terms` are `[search, limit, order]`. */
export interface FilteredDeck extends DeckBase {
  dyn: 1;
  terms: Array<[search: string, limit: number, order: number]>;
  resched: boolean;
  delays?: number[] | null;
}

export type Deck = NormalDeck | FilteredDeck;

/** F.2.3 deck options preset. */
export interface Preset extends WithExtra {
  id: number;
  name: string;
  mod: number;
  new: {
    delays: number[];
    ints: [graduating: number, easy: number, unused: number];
    initialFactor: number;
    perDay: number;
    order: number;
    bury: boolean;
  } & WithExtra;
  rev: {
    perDay: number;
    ease4: number;
    ivlFct: number;
    maxIvl: number;
    hardFactor: number;
    bury: boolean;
  } & WithExtra;
  lapse: {
    delays: number[];
    mult: number;
    minInt: number;
    leechFails: number;
    leechAction: 0 | 1;
  } & WithExtra;
  maxTaken: number;
  timer: number;
  autoplay: boolean;
  replayq: boolean;
  buryInterdayLearning: boolean;
  newMix?: number;
  interdayLearningMix?: number;
  newSortOrder?: number;
  newGatherPriority?: number;
  reviewOrder?: number;
  fsrsParams6?: number[];
  fsrsParams5?: number[];
  fsrsWeights?: number[];
  desiredRetention: number;
}

/** F.2.4 field of a note type. */
export interface NotetypeField extends WithExtra {
  name: string;
  ord: number;
  sticky: boolean;
  rtl: boolean;
  font: string;
  size: number;
  description?: string;
  plainText?: boolean;
  collapsed?: boolean;
  excludeFromSearch?: boolean;
}

/** F.2.4 card template of a note type. */
export interface NotetypeTemplate extends WithExtra {
  name: string;
  ord: number;
  qfmt: string;
  afmt: string;
  bqfmt: string;
  bafmt: string;
  /** Deck override or null. */
  did: number | null;
  bfont?: string;
  bsize?: number;
}

/** F.2.4 note type; `type` 0 standard, 1 cloze. */
export interface Notetype extends WithExtra {
  id: number;
  name: string;
  type: 0 | 1;
  mod: number;
  /** Sort field index. */
  sortf: number;
  /** Last deck used. */
  did?: number | null;
  css: string;
  latexPre?: string;
  latexPost?: string;
  latexsvg?: boolean;
  req?: unknown;
  tags?: string[];
  vers?: unknown[];
  flds: NotetypeField[];
  tmpls: NotetypeTemplate[];
}

export interface Note extends WithExtra {
  id: number;
  guid: string;
  mid: number;
  /** Epoch seconds. */
  mod: number;
  tags: string[];
  fields: string[];
  /** Sort field, derived (BR-052). */
  sfld: string | number;
  /** First-field checksum, derived (BR-061). */
  csum: number;
  /** Derived (BR-053, BR-070); not in backups. */
  searchText: string;
}

export interface Card extends WithExtra {
  id: number;
  nid: number;
  did: number;
  ord: number;
  /** Epoch seconds. */
  mod: number;
  type: 0 | 1 | 2 | 3;
  queue: -3 | -2 | -1 | 0 | 1 | 2 | 3 | 4;
  due: number;
  ivl: number;
  factor: number;
  reps: number;
  lapses: number;
  left: number;
  odue: number;
  odid: number;
  flags: number;
  /** Anki: cards.data JSON. */
  fsrs?: { s: number; d: number; dr?: number; lrt?: number };
  /** Queue position before the card left the new queue (Anki: cards.data `pos`, D-58). */
  originalPosition?: number;
}

export interface RevlogEntry extends WithExtra {
  /** Answer time, epoch ms. */
  id: number;
  cid: number;
  ease: 0 | 1 | 2 | 3 | 4;
  ivl: number;
  lastIvl: number;
  factor: number;
  time: number;
  type: 0 | 1 | 2 | 3 | 4 | 5;
}

/** Derived; rebuilt from the revlog when needed (BR-071). */
export interface DailyStats extends WithExtra {
  day: number;
  did: number;
  count: number;
  timeMs: number;
  byType: [learn: number, review: number, relearn: number, filtered: number, manual: number];
  again: number;
  youngCorrect: number;
  youngTotal: number;
  matureCorrect: number;
  matureTotal: number;
  introduced: number;
}

export interface MediaFile extends WithExtra {
  name: string;
  blob: Blob;
  sha1: string;
  size: number;
  mtime: number;
}

export interface UndoEntry extends WithExtra {
  seq?: number;
  label: string;
  ops: Array<{ store: string; key: RecordKey; before: unknown }>;
  created: number;
}

/** Records of the `meta` store (§8.4.1). */
export type MetaRecord =
  | { key: 'config'; value: CollectionConfig }
  | { key: 'settings'; value: Settings }
  | { key: 'collectionId'; value: string }
  | { key: string; value: unknown };

/** Record type per object store of the collection database (§8.4.1). */
export interface CollectionStores {
  meta: MetaRecord;
  decks: Deck;
  presets: Preset;
  notetypes: Notetype;
  notes: Note;
  cards: Card;
  revlog: RevlogEntry;
  dailyStats: DailyStats;
  media: MediaFile;
  undo: UndoEntry;
}

export type StoreName = keyof CollectionStores;

/** Stores whose records carry `mod` in epoch seconds (FR-004). */
export const MOD_STORES = ['decks', 'presets', 'notetypes', 'notes', 'cards'] as const satisfies readonly StoreName[];

/** Stores with numeric millisecond-timestamp ids (FR-006). */
export const ID_STORES = [
  'decks',
  'presets',
  'notetypes',
  'notes',
  'cards',
  'revlog',
] as const satisfies readonly StoreName[];
