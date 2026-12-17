// Shared inputs for the SM-2 scenario tables and unit tests (plan IU-021).
// The preset is the stock default preset (spec F.2.3); rows override single keys.
import { stockCollection } from '../../../src/domain/model/stock';
import type { Card, CollectionConfig, Preset } from '../../../src/domain/model/types';
import type { AnswerContext } from '../../../src/domain/scheduler/answer';

/** Answer time: epoch ms. NOW_S is the same instant in epoch seconds (card.due of queue 1). */
export const NOW = 1_800_000_000_000;
export const NOW_S = NOW / 1000;
export const TODAY = 100;
/** The next scheduler day starts 12 h after NOW, so default intraday steps end today. */
export const DAY_CUTOFF = NOW_S + 12 * 3600;

const stock = stockCollection({ nowMs: NOW, timezoneOffset: 0, notetypeIds: [1, 2, 3, 4, 5] });

export const CONFIG: CollectionConfig = { ...stock.config, crt: DAY_CUTOFF - (TODAY + 1) * 86_400 };

function defaultPreset(): Preset {
  const preset = stock.presets[0];
  if (!preset) throw new Error('stock preset missing');
  return preset;
}
export const PRESET: Preset = defaultPreset();

export interface PresetChange {
  new?: Partial<Preset['new']>;
  rev?: Partial<Preset['rev']>;
  lapse?: Partial<Preset['lapse']>;
  maxTaken?: number;
}

export function preset(change: PresetChange = {}): Preset {
  return {
    ...PRESET,
    new: { ...PRESET.new, ...change.new },
    rev: { ...PRESET.rev, ...change.rev },
    lapse: { ...PRESET.lapse, ...change.lapse },
    maxTaken: change.maxTaken ?? PRESET.maxTaken,
  };
}

/** A new card; rows override the fields they need. */
export const NEW_CARD: Card = {
  id: 1_700_000_000_123,
  nid: 1_700_000_000_100,
  did: 1,
  ord: 0,
  mod: 0,
  type: 0,
  queue: 0,
  due: 5,
  ivl: 0,
  factor: 0,
  reps: 0,
  lapses: 0,
  left: 0,
  odue: 0,
  odid: 0,
  flags: 0,
};

export function card(change: Partial<Card> = {}): Card {
  return { ...NEW_CARD, ...change };
}

/** A review card due today: ivl 10, ease 2.50. */
export function reviewCard(change: Partial<Card> = {}): Card {
  return card({ type: 2, queue: 2, due: TODAY, ivl: 10, factor: 2500, reps: 5, ...change });
}

/** No fuzz offset: r = 0.5 puts the interval in the middle of its fuzz range (BR-034). */
export const NO_FUZZ = (): number => 0.5;

export function ctx(change: Partial<AnswerContext> = {}): AnswerContext {
  return { now: NOW, today: TODAY, preset: PRESET, config: CONFIG, timeMs: 5000, fuzz: NO_FUZZ, ...change };
}

/** Like ctx(), but with the production fuzz source (fuzzRandom by card id and reps). */
export function seededCtx(change: Partial<AnswerContext> = {}): AnswerContext {
  const options = ctx(change);
  delete options.fuzz;
  return options;
}
