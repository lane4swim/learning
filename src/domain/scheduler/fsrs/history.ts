// Memory state of a card from its revlog (FR-086, BR-039), or from its SM-2 fields when the
// history is not usable. Pure; elapsed time is counted in scheduler days from `config.crt`.
import type { Card, CollectionConfig, RevlogEntry } from '../../model/types';
import type { FsrsModel, MemoryState } from './model';

export type StateSource = 'history' | 'sm2' | 'none';

export interface DerivedState {
  state: MemoryState | null;
  source: StateSource;
  /** Last review, epoch seconds (history only). */
  lrt?: number;
}

/** Scheduler day of an epoch-seconds time (BR-010, with the collection's creation time). */
export function dayOf(seconds: number, config: CollectionConfig): number {
  return Math.floor((seconds - config.crt) / 86_400);
}

const isAnswer = (r: RevlogEntry): boolean => r.ease >= 1 && r.ease <= 4 && r.type <= 3;
/** A manual entry with ivl 0 marks a reset to new (Anki "forget"). */
const isReset = (r: RevlogEntry): boolean => r.ease === 0 && r.ivl === 0;

export function memoryStateFromRevlog(
  card: Card,
  revlog: readonly RevlogEntry[],
  model: FsrsModel,
  config: CollectionConfig,
): DerivedState {
  const sorted = [...revlog].sort((a, b) => a.id - b.id);
  let start = 0;
  sorted.forEach((r, i) => {
    if (isReset(r)) start = i + 1;
  });
  const answers = sorted.slice(start).filter(isAnswer);
  const first = answers[0];
  if (first?.type === 0) {
    let state: MemoryState | null = null;
    let lastDay = 0;
    let lastSeconds = 0;
    for (const r of answers) {
      const seconds = Math.floor(r.id / 1000);
      const day = dayOf(seconds, config);
      state = model.next(state, state === null ? 0 : day - lastDay, r.ease as 1 | 2 | 3 | 4);
      lastDay = day;
      lastSeconds = seconds;
    }
    return { state, source: 'history', lrt: lastSeconds };
  }
  if (card.type !== 0 && card.ivl > 0) {
    return { state: model.fromSm2(card.factor || 2500, card.ivl), source: 'sm2' };
  }
  return { state: null, source: 'none' };
}
