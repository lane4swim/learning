// Stock collection content created by FR-002: config (F.2.1), the Default deck and preset
// (F.2.2, F.2.3) and the five stock note types of spec §8.7. Pure: time, the timezone offset and
// the note type ids are passed in.
import { modSeconds } from './ids';
import type {
  CollectionConfig,
  NormalDeck,
  Notetype,
  NotetypeField,
  NotetypeTemplate,
  Preset,
  Settings,
} from './types';

/** Default card CSS of §8.7. */
export const DEFAULT_CSS =
  '.card { font-family: arial; font-size: 20px; text-align: center; color: black; background-color: white; }';
/** Cloze additions; the night-mode colour is Anki's (§8.7 names the variant without a value). */
const CLOZE_CSS = `${DEFAULT_CSS}\n.cloze { font-weight: bold; color: blue; }\n.nightMode .cloze { color: lightblue; }`;

const ROLLOVER = 4;
export const DEFAULT_DECK_ID = 1;
export const DEFAULT_PRESET_ID = 1;

/**
 * BR-010 crt: the epoch seconds of `rollover` o'clock local time on the scheduler day of `nowMs`
 * (before the rollover hour that is the previous calendar day). `timezoneOffset` is in minutes
 * west of UTC, as Date#getTimezoneOffset() returns it.
 */
export function creationTime(nowMs: number, timezoneOffset: number, rollover = ROLLOVER): number {
  const offsetSeconds = timezoneOffset * 60;
  const localSeconds = Math.floor(nowMs / 1000) - offsetSeconds;
  const shift = rollover * 3600;
  const dayStart = Math.floor((localSeconds - shift) / 86400) * 86400 + shift;
  return dayStart + offsetSeconds;
}

function field(name: string, ord: number): NotetypeField {
  return {
    name,
    ord,
    sticky: false,
    rtl: false,
    font: 'Arial',
    size: 20,
    description: '',
    plainText: false,
    collapsed: false,
    excludeFromSearch: false,
  };
}

function template(name: string, ord: number, qfmt: string, afmt: string): NotetypeTemplate {
  return { name, ord, qfmt, afmt, bqfmt: '', bafmt: '', did: null, bfont: '', bsize: 0 };
}

interface StockNotetype {
  name: string;
  type: 0 | 1;
  fields: string[];
  templates: Array<[name: string, qfmt: string, afmt: string]>;
}

const BASIC_CARD: [string, string, string] = ['Card 1', '{{Front}}', '{{FrontSide}}<hr id=answer>{{Back}}'];
const REVERSE_BACK = '{{FrontSide}}<hr id=answer>{{Front}}';

/** §8.7, in creation order. */
const STOCK_NOTETYPES: StockNotetype[] = [
  { name: 'Basic', type: 0, fields: ['Front', 'Back'], templates: [BASIC_CARD] },
  {
    name: 'Basic (and reversed card)',
    type: 0,
    fields: ['Front', 'Back'],
    templates: [BASIC_CARD, ['Card 2', '{{Back}}', REVERSE_BACK]],
  },
  {
    name: 'Basic (optional reversed card)',
    type: 0,
    fields: ['Front', 'Back', 'Add Reverse'],
    templates: [BASIC_CARD, ['Card 2', '{{#Add Reverse}}{{Back}}{{/Add Reverse}}', REVERSE_BACK]],
  },
  {
    name: 'Basic (type in the answer)',
    type: 0,
    fields: ['Front', 'Back'],
    templates: [['Card 1', '{{Front}}<br>{{type:Back}}', '{{Front}}<hr id=answer>{{type:Back}}']],
  },
  {
    name: 'Cloze',
    type: 1,
    fields: ['Text', 'Back Extra'],
    templates: [['Cloze', '{{cloze:Text}}', '{{cloze:Text}}<br>{{Back Extra}}']],
  },
];

export const STOCK_NOTETYPE_COUNT = STOCK_NOTETYPES.length;

export interface StockCollectionInput {
  nowMs: number;
  /** Minutes west of UTC (Date#getTimezoneOffset()). */
  timezoneOffset: number;
  /** One id per stock note type, in §8.7 order (FR-006). */
  notetypeIds: readonly number[];
}

export interface StockCollection {
  config: CollectionConfig;
  settings: Settings;
  decks: NormalDeck[];
  presets: Preset[];
  notetypes: Notetype[];
}

/** The content of a new collection (FR-002). */
export function stockCollection({ nowMs, timezoneOffset, notetypeIds }: StockCollectionInput): StockCollection {
  if (notetypeIds.length !== STOCK_NOTETYPES.length) {
    throw new RangeError(`expected ${String(STOCK_NOTETYPES.length)} note type ids`);
  }
  const mod = modSeconds(nowMs);
  const notetypes = STOCK_NOTETYPES.map((stock, i): Notetype => ({
    id: notetypeIds[i] ?? 0,
    name: stock.name,
    type: stock.type,
    mod,
    sortf: 0,
    did: null,
    css: stock.type === 1 ? CLOZE_CSS : DEFAULT_CSS,
    tags: [],
    flds: stock.fields.map(field),
    tmpls: stock.templates.map(([name, qfmt, afmt], ord) => template(name, ord, qfmt, afmt)),
  }));

  const config: CollectionConfig = {
    crt: creationTime(nowMs, timezoneOffset, ROLLOVER),
    curDeck: DEFAULT_DECK_ID,
    activeDecks: [DEFAULT_DECK_ID],
    curModel: notetypes[0]?.id ?? 0,
    nextPos: 1,
    sortType: 'noteFld',
    sortBackwards: false,
    schedVer: 2,
    sched2021: true,
    rollover: ROLLOVER,
    collapseTime: 1200,
    timeLim: 0,
    estTimes: true,
    dueCounts: true,
    addToCur: true,
    dayLearnFirst: false,
    newSpread: 0,
    fsrs: false,
    creationOffset: timezoneOffset,
    localOffset: timezoneOffset,
  };

  const deck: NormalDeck = {
    id: DEFAULT_DECK_ID,
    name: 'Default',
    nameKey: 'default',
    desc: '',
    mod,
    dyn: 0,
    conf: DEFAULT_PRESET_ID,
    collapsed: false,
    browserCollapsed: false,
    newToday: [0, 0],
    revToday: [0, 0],
    lrnToday: [0, 0],
    timeToday: [0, 0],
    extendNew: 10,
    extendRev: 50,
  };

  // F.2.3 defaults. The v3 display-order keys and the FSRS parameter arrays stay absent: their
  // encodings belong to IU-020/IU-023/IU-045, and absent means the §11.2.6 default.
  const preset: Preset = {
    id: DEFAULT_PRESET_ID,
    name: 'Default',
    mod,
    new: { delays: [1, 10], ints: [1, 4, 0], initialFactor: 2500, perDay: 20, order: 1, bury: false },
    rev: { perDay: 200, ease4: 1.3, ivlFct: 1, maxIvl: 36500, hardFactor: 1.2, bury: false },
    lapse: { delays: [10], mult: 0, minInt: 1, leechFails: 8, leechAction: 1 },
    maxTaken: 60,
    timer: 0,
    autoplay: true,
    replayq: true,
    buryInterdayLearning: false,
    desiredRetention: 0.9,
  };

  return { config, settings: {}, decks: [deck], presets: [preset], notetypes };
}
