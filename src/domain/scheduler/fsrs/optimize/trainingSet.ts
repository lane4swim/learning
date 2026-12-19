// Training set of the FSRS optimiser (FR-087): one review sequence per card from the revlog, with
// the rules of src/domain/scheduler/fsrs/history.ts (BR-039): answers only (manual and rescheduled
// entries skipped), a reset to new starts the history again, and a history that does not start
// with a learning answer (e.g. imported SM-2 history) is not used. Deltas are scheduler days.
import type { RevlogEntry } from '../../../model/types';

export interface TrainingItem {
  /** Days since the previous answer; 0 for the first answer and for same-day answers. */
  deltas: number[];
  /** Ratings 1…4. */
  ratings: number[];
}

const isAnswer = (r: RevlogEntry): boolean => r.ease >= 1 && r.ease <= 4 && r.type <= 3;
const isReset = (r: RevlogEntry): boolean => r.ease === 0 && r.ivl === 0;

/** `dayOfMs` maps an answer time (epoch ms) to its scheduler day. Items are ordered by card id. */
export function buildTrainingSet(revlog: Iterable<RevlogEntry>, dayOfMs: (ms: number) => number): TrainingItem[] {
  const byCard = new Map<number, RevlogEntry[]>();
  for (const r of revlog) {
    const list = byCard.get(r.cid);
    if (list) list.push(r);
    else byCard.set(r.cid, [r]);
  }
  const items: TrainingItem[] = [];
  for (const cid of [...byCard.keys()].sort((a, b) => a - b)) {
    const sorted = (byCard.get(cid) ?? []).sort((a, b) => a.id - b.id);
    let start = 0;
    sorted.forEach((r, i) => {
      if (isReset(r)) start = i + 1;
    });
    const answers = sorted.slice(start).filter(isAnswer);
    if (answers[0]?.type !== 0) continue;
    const deltas: number[] = [];
    const ratings: number[] = [];
    let lastDay = 0;
    answers.forEach((r, i) => {
      const day = dayOfMs(r.id);
      deltas.push(i === 0 ? 0 : Math.max(0, day - lastDay));
      ratings.push(r.ease);
      lastDay = day;
    });
    items.push({ deltas, ratings });
  }
  return items;
}

/** Answers that are predicted (not the first of a card, at least one day after the previous). */
export function reviewCount(set: readonly TrainingItem[]): number {
  let n = 0;
  for (const item of set) for (let i = 1; i < item.deltas.length; i += 1) if ((item.deltas[i] ?? 0) >= 1) n += 1;
  return n;
}
