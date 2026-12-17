// Shared builders for the queue scenario tables and unit tests (plan IU-020).
import { stockCollection } from '../../../src/domain/model/stock';
import type { Card, DayCount, Deck, Preset } from '../../../src/domain/model/types';
import type { QueueInput } from '../../../src/domain/scheduler/queue';

/** Study time: epoch ms; NOW_S is the same instant in epoch seconds (card.due of queue 1). */
export const NOW = 1_800_000_000_000;
export const NOW_S = NOW / 1000;
export const TODAY = 100;
export const COLLAPSE = 1200;

const stock = stockCollection({ nowMs: NOW, timezoneOffset: 0, notetypeIds: [1, 2, 3, 4, 5] });
function stockPreset(): Preset {
  const first = stock.presets[0];
  if (!first) throw new Error('stock preset missing');
  return first;
}
const STOCK_PRESET: Preset = stockPreset();

export interface PresetSpec {
  newPerDay?: number;
  revPerDay?: number;
  buryNew?: boolean;
  buryReviews?: boolean;
  buryInterday?: boolean;
  newGatherPriority?: number;
  newSortOrder?: number;
  newMix?: number;
  interdayLearningMix?: number;
  reviewOrder?: number;
  ignoreReviewLimit?: boolean;
}

export function preset(id: number, spec: PresetSpec = {}): Preset {
  const base: Preset = {
    ...STOCK_PRESET,
    id,
    name: `P${String(id)}`,
    new: { ...STOCK_PRESET.new, perDay: spec.newPerDay ?? 100, bury: spec.buryNew ?? false },
    rev: { ...STOCK_PRESET.rev, perDay: spec.revPerDay ?? 1000, bury: spec.buryReviews ?? false },
    lapse: { ...STOCK_PRESET.lapse },
  };
  base.buryInterdayLearning = spec.buryInterday ?? false;
  if (spec.newGatherPriority !== undefined) base.newGatherPriority = spec.newGatherPriority;
  if (spec.newSortOrder !== undefined) base.newSortOrder = spec.newSortOrder;
  if (spec.newMix !== undefined) base.newMix = spec.newMix;
  if (spec.interdayLearningMix !== undefined) base.interdayLearningMix = spec.interdayLearningMix;
  if (spec.reviewOrder !== undefined) base.reviewOrder = spec.reviewOrder;
  if (spec.ignoreReviewLimit) base.extra = { ...base.extra, newCardsIgnoreReviewLimit: true };
  return base;
}

export interface DeckSpec {
  newToday?: DayCount;
  revToday?: DayCount;
}

export function deck(id: number, name: string, conf = 1, spec: DeckSpec = {}): Deck {
  return {
    id,
    name,
    nameKey: name.toLowerCase(),
    mod: 0,
    dyn: 0,
    conf,
    desc: '',
    collapsed: false,
    browserCollapsed: false,
    extendNew: 0,
    extendRev: 0,
    newToday: spec.newToday ?? [TODAY, 0],
    revToday: spec.revToday ?? [TODAY, 0],
    lrnToday: [TODAY, 0],
    timeToday: [TODAY, 0],
  };
}

export function filteredDeck(id: number, name: string): Deck {
  return {
    id,
    name,
    nameKey: name.toLowerCase(),
    mod: 0,
    dyn: 1,
    terms: [['', 100, 0]],
    resched: true,
  };
}

const BLANK: Card = {
  id: 0,
  nid: 0,
  did: 1,
  ord: 0,
  mod: 0,
  type: 0,
  queue: 0,
  due: 0,
  ivl: 0,
  factor: 0,
  reps: 0,
  lapses: 0,
  left: 0,
  odue: 0,
  odid: 0,
  flags: 0,
};

export type CardKind = 'new' | 'learn' | 'interday' | 'review';

/** A card of `kind`; `due` is a position (new), epoch seconds (learn) or a day (interday, review). */
export function card(id: number, did: number, kind: CardKind, due: number, change: Partial<Card> = {}): Card {
  const shape: Record<CardKind, Partial<Card>> = {
    new: { type: 0, queue: 0 },
    learn: { type: 1, queue: 1, left: 1001, factor: 2500 },
    interday: { type: 1, queue: 3, left: 1001, factor: 2500 },
    review: { type: 2, queue: 2, ivl: 10, factor: 2500, reps: 5 },
  };
  return { ...BLANK, id, nid: id, did, due, ...shape[kind], ...change };
}

export function input(rootDeckId: number, decks: Deck[], presets: Preset[], cards: Card[], nowMs = NOW): QueueInput {
  return { rootDeckId, decks, presets, cards, today: TODAY, nowMs, collapseTime: COLLAPSE };
}
