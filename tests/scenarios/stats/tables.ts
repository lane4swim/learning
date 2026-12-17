// TC-148 rows: how one revlog entry changes the daily aggregate (BR-071, plan IU-035).
// Fields not listed stay 0. Answers are ease 1–4; manual entries (type 4, 5) have ease 0.
import type { RevlogEntry } from '../../../src/domain/model/types';

export interface ApplyRow {
  why: string;
  entry: Pick<RevlogEntry, 'ease' | 'type' | 'lastIvl' | 'time'>;
  introduced?: boolean;
  /** Changed fields of a zero record. */
  expected: Record<string, number | number[]>;
}

export const APPLY_ROWS: ApplyRow[] = [
  {
    why: 'first answer of a new card (learning, Good): counted, introduced',
    entry: { ease: 3, type: 0, lastIvl: 0, time: 8000 },
    introduced: true,
    expected: { count: 1, timeMs: 8000, byType: [1, 0, 0, 0, 0], introduced: 1 },
  },
  {
    why: 'learning Again: counted, again, not introduced on a later step',
    entry: { ease: 1, type: 0, lastIvl: -600, time: 4000 },
    expected: { count: 1, timeMs: 4000, byType: [1, 0, 0, 0, 0], again: 1 },
  },
  {
    why: 'young review (lastIvl 20) Good: young correct',
    entry: { ease: 3, type: 1, lastIvl: 20, time: 5000 },
    expected: { count: 1, timeMs: 5000, byType: [0, 1, 0, 0, 0], youngCorrect: 1, youngTotal: 1 },
  },
  {
    why: 'mature review (lastIvl 21, the boundary) Hard: mature correct',
    entry: { ease: 2, type: 1, lastIvl: 21, time: 5000 },
    expected: { count: 1, timeMs: 5000, byType: [0, 1, 0, 0, 0], matureCorrect: 1, matureTotal: 1 },
  },
  {
    why: 'mature review Again: mature total and again, not correct',
    entry: { ease: 1, type: 1, lastIvl: 100, time: 9000 },
    expected: { count: 1, timeMs: 9000, byType: [0, 1, 0, 0, 0], again: 1, matureTotal: 1 },
  },
  {
    why: 'young review Easy',
    entry: { ease: 4, type: 1, lastIvl: 3, time: 2000 },
    expected: { count: 1, timeMs: 2000, byType: [0, 1, 0, 0, 0], youngCorrect: 1, youngTotal: 1 },
  },
  {
    why: 'relearning Good: counted, not young/mature',
    entry: { ease: 3, type: 2, lastIvl: -600, time: 3000 },
    expected: { count: 1, timeMs: 3000, byType: [0, 0, 1, 0, 0] },
  },
  {
    why: 'filtered (cram) answer Again',
    entry: { ease: 1, type: 3, lastIvl: 30, time: 3000 },
    expected: { count: 1, timeMs: 3000, byType: [0, 0, 0, 1, 0], again: 1 },
  },
  {
    why: 'manual entry (type 4, ease 0): only the manual slot',
    entry: { ease: 0, type: 4, lastIvl: 0, time: 0 },
    expected: { byType: [0, 0, 0, 0, 1] },
  },
  {
    why: 'rescheduled entry (type 5, ease 0): counted as manual',
    entry: { ease: 0, type: 5, lastIvl: 10, time: 0 },
    expected: { byType: [0, 0, 0, 0, 1] },
  },
];
