// Scenario tables for SM-2 answers (plan IU-021; spec BR-030…BR-033, BR-036; D-11).
// Each row: card before, rating, preset, expected card after and revlog entry, and why.
// Expected values are worked out by hand from the BR text, not produced by the code under test.
// Common inputs (fixtures.ts): now = NOW_S (epoch s), today = 100, the next day starts at
// NOW_S + 12 h, stock preset (new.delays [1, 10], new.ints [1, 4], initialFactor 2500,
// hardFactor 1.2, ease4 1.3, ivlFct 1, maxIvl 36500, lapse.delays [10], mult 0, minInt 1).
// Fuzz has no offset (r = 0.5, see fixtures.ts); fuzz itself is TC-026.
// `left` = remaining_today·1000 + remaining_total (Appendix F); here every remaining step of
// the default presets ends before the next day starts, so remaining_today = remaining_total.
import type { Card, Preset, RevlogEntry } from '../../../src/domain/model/types';
import type { Rating } from '../../../src/domain/scheduler/answer';
import { card, NOW_S, preset, reviewCard, TODAY } from './fixtures';

export interface AnswerRow {
  why: string;
  before: Card;
  rating: Rating;
  preset?: Preset;
  after: Pick<Card, 'type' | 'queue' | 'due' | 'ivl' | 'factor' | 'reps' | 'lapses' | 'left'>;
  revlog: Pick<RevlogEntry, 'type' | 'ivl' | 'lastIvl' | 'factor'>;
}

const learningStep1 = card({ type: 1, queue: 1, due: NOW_S, reps: 1, left: 1001 });
const learningStep0 = card({ type: 1, queue: 1, due: NOW_S, reps: 1, left: 2002 });

/** TC-020 learning steps (BR-030). */
export const LEARNING: AnswerRow[] = [
  {
    why: 'new card, Again: step 0, due in steps[0] = 1 min',
    before: card(),
    rating: 1,
    after: { type: 1, queue: 1, due: NOW_S + 60, ivl: 0, factor: 0, reps: 1, lapses: 0, left: 2002 },
    revlog: { type: 0, ivl: -60, lastIvl: 0, factor: 0 },
  },
  {
    why: 'new card, Hard on the first of 2+ steps: (1 + 10) / 2 = 5.5 min',
    before: card(),
    rating: 2,
    after: { type: 1, queue: 1, due: NOW_S + 330, ivl: 0, factor: 0, reps: 1, lapses: 0, left: 2002 },
    revlog: { type: 0, ivl: -330, lastIvl: 0, factor: 0 },
  },
  {
    why: 'new card, Good: next step (10 min), one step remains',
    before: card(),
    rating: 3,
    after: { type: 1, queue: 1, due: NOW_S + 600, ivl: 0, factor: 0, reps: 1, lapses: 0, left: 1001 },
    revlog: { type: 0, ivl: -600, lastIvl: 0, factor: 0 },
  },
  {
    why: 'learning on the last step, Hard: later steps repeat the current step (10 min)',
    before: learningStep1,
    rating: 2,
    after: { type: 1, queue: 1, due: NOW_S + 600, ivl: 0, factor: 0, reps: 2, lapses: 0, left: 1001 },
    revlog: { type: 0, ivl: -600, lastIvl: -600, factor: 0 },
  },
  {
    why: 'learning on the last step, Again: back to step 0 (1 min)',
    before: learningStep1,
    rating: 1,
    after: { type: 1, queue: 1, due: NOW_S + 60, ivl: 0, factor: 0, reps: 2, lapses: 0, left: 2002 },
    revlog: { type: 0, ivl: -60, lastIvl: -600, factor: 0 },
  },
  {
    why: 'learning on step 0, Good: step 1 (10 min)',
    before: learningStep0,
    rating: 3,
    after: { type: 1, queue: 1, due: NOW_S + 600, ivl: 0, factor: 0, reps: 2, lapses: 0, left: 1001 },
    revlog: { type: 0, ivl: -600, lastIvl: -60, factor: 0 },
  },
  {
    why: 'one step only, Hard on the first step: min(10 · 1.5, 10 + 1 day) = 15 min',
    before: card(),
    rating: 2,
    preset: preset({ new: { delays: [10] } }),
    after: { type: 1, queue: 1, due: NOW_S + 900, ivl: 0, factor: 0, reps: 1, lapses: 0, left: 1001 },
    revlog: { type: 0, ivl: -900, lastIvl: 0, factor: 0 },
  },
  {
    why: 'a step of 1 day puts the card into queue 3 with due = day number; it ends after today',
    before: card(),
    rating: 1,
    preset: preset({ new: { delays: [1440] } }),
    after: { type: 1, queue: 3, due: TODAY + 1, ivl: 0, factor: 0, reps: 1, lapses: 0, left: 1001 },
    revlog: { type: 0, ivl: 1, lastIvl: 0, factor: 0 },
  },
  {
    why: 'Good from step 0 to a 1-day step: queue 3, due tomorrow',
    before: learningStep0,
    rating: 3,
    preset: preset({ new: { delays: [1, 1440] } }),
    after: { type: 1, queue: 3, due: TODAY + 1, ivl: 0, factor: 0, reps: 2, lapses: 0, left: 1001 },
    revlog: { type: 0, ivl: 1, lastIvl: -60, factor: 0 },
  },
];

/** TC-021 graduation (BR-030). */
export const GRADUATION: AnswerRow[] = [
  {
    why: 'Good on the last step: graduating interval new.ints[0] = 1 day, factor = initialFactor',
    before: learningStep1,
    rating: 3,
    after: { type: 2, queue: 2, due: TODAY + 1, ivl: 1, factor: 2500, reps: 2, lapses: 0, left: 0 },
    revlog: { type: 0, ivl: 1, lastIvl: -600, factor: 2500 },
  },
  {
    why: 'Easy on a new card graduates at once with new.ints[1] = 4 days',
    before: card(),
    rating: 4,
    after: { type: 2, queue: 2, due: TODAY + 4, ivl: 4, factor: 2500, reps: 1, lapses: 0, left: 0 },
    revlog: { type: 0, ivl: 4, lastIvl: 0, factor: 2500 },
  },
  {
    why: 'Easy during learning graduates with the easy interval and a custom initial factor',
    before: learningStep0,
    rating: 4,
    preset: preset({ new: { initialFactor: 2300 } }),
    after: { type: 2, queue: 2, due: TODAY + 4, ivl: 4, factor: 2300, reps: 2, lapses: 0, left: 0 },
    revlog: { type: 0, ivl: 4, lastIvl: -60, factor: 2300 },
  },
  {
    why: 'the graduating interval is capped at maxIvl',
    before: learningStep1,
    rating: 3,
    preset: preset({ new: { ints: [10, 20, 0] }, rev: { maxIvl: 5 } }),
    after: { type: 2, queue: 2, due: TODAY + 5, ivl: 5, factor: 2500, reps: 2, lapses: 0, left: 0 },
    revlog: { type: 0, ivl: 5, lastIvl: -600, factor: 2500 },
  },
];

/** TC-022 review Hard/Good/Easy (BR-031). */
export const REVIEW: AnswerRow[] = [
  {
    why: 'Hard: 10 · 1.2 = 12 (≥ ivl + 1); ease −0.15',
    before: reviewCard(),
    rating: 2,
    after: { type: 2, queue: 2, due: TODAY + 12, ivl: 12, factor: 2350, reps: 6, lapses: 0, left: 0 },
    revlog: { type: 1, ivl: 12, lastIvl: 10, factor: 2350 },
  },
  {
    why: 'Good: 10 · 2.5 = 25; ease unchanged',
    before: reviewCard(),
    rating: 3,
    after: { type: 2, queue: 2, due: TODAY + 25, ivl: 25, factor: 2500, reps: 6, lapses: 0, left: 0 },
    revlog: { type: 1, ivl: 25, lastIvl: 10, factor: 2500 },
  },
  {
    why: 'Easy: 10 · 2.5 · 1.3 = 32.5, rounded 33; ease +0.15',
    before: reviewCard(),
    rating: 4,
    after: { type: 2, queue: 2, due: TODAY + 33, ivl: 33, factor: 2650, reps: 6, lapses: 0, left: 0 },
    revlog: { type: 1, ivl: 33, lastIvl: 10, factor: 2650 },
  },
  {
    why: '4 days late, Hard: lateness is not used: 10 · 1.2 = 12',
    before: reviewCard({ due: TODAY - 4 }),
    rating: 2,
    after: { type: 2, queue: 2, due: TODAY + 12, ivl: 12, factor: 2350, reps: 6, lapses: 0, left: 0 },
    revlog: { type: 1, ivl: 12, lastIvl: 10, factor: 2350 },
  },
  {
    why: '4 days late, Good: (10 + 4/2) · 2.5 = 30',
    before: reviewCard({ due: TODAY - 4 }),
    rating: 3,
    after: { type: 2, queue: 2, due: TODAY + 30, ivl: 30, factor: 2500, reps: 6, lapses: 0, left: 0 },
    revlog: { type: 1, ivl: 30, lastIvl: 10, factor: 2500 },
  },
  {
    why: '4 days late, Easy: (10 + 4) · 2.5 · 1.3 = 45.5, rounded 46',
    before: reviewCard({ due: TODAY - 4 }),
    rating: 4,
    after: { type: 2, queue: 2, due: TODAY + 46, ivl: 46, factor: 2650, reps: 6, lapses: 0, left: 0 },
    revlog: { type: 1, ivl: 46, lastIvl: 10, factor: 2650 },
  },
  {
    why: 'ivl 1, Hard: 1 · 1.2 = 1.2, at least ivl + 1 = 2',
    before: reviewCard({ ivl: 1 }),
    rating: 2,
    after: { type: 2, queue: 2, due: TODAY + 2, ivl: 2, factor: 2350, reps: 6, lapses: 0, left: 0 },
    revlog: { type: 1, ivl: 2, lastIvl: 1, factor: 2350 },
  },
  {
    why: 'ivl 1, ease 1.30, Good: 1 · 1.3 = 1.3, at least Hard (2) + 1 = 3',
    before: reviewCard({ ivl: 1, factor: 1300 }),
    rating: 3,
    after: { type: 2, queue: 2, due: TODAY + 3, ivl: 3, factor: 1300, reps: 6, lapses: 0, left: 0 },
    revlog: { type: 1, ivl: 3, lastIvl: 1, factor: 1300 },
  },
  {
    why: 'ivl 1, ease 1.30, Easy: 1 · 1.3 · 1.3 = 1.69, at least Good (3) + 1 = 4',
    before: reviewCard({ ivl: 1, factor: 1300 }),
    rating: 4,
    after: { type: 2, queue: 2, due: TODAY + 4, ivl: 4, factor: 1450, reps: 6, lapses: 0, left: 0 },
    revlog: { type: 1, ivl: 4, lastIvl: 1, factor: 1450 },
  },
];

/** TC-023 lapse (BR-033). */
export const LAPSE: AnswerRow[] = [
  {
    why: 'Again on review: lapses + 1, ease −0.20, relearning step 0 (10 min); ivl = max(1, round(10 · 0)) = 1',
    before: reviewCard(),
    rating: 1,
    after: { type: 3, queue: 1, due: NOW_S + 600, ivl: 1, factor: 2300, reps: 6, lapses: 1, left: 1001 },
    revlog: { type: 1, ivl: -600, lastIvl: 10, factor: 2300 },
  },
  {
    why: 'lapse.mult 0.5: lapse interval round(10 · 0.5) = 5, applied on graduation',
    before: reviewCard(),
    rating: 1,
    preset: preset({ lapse: { mult: 0.5 } }),
    after: { type: 3, queue: 1, due: NOW_S + 600, ivl: 5, factor: 2300, reps: 6, lapses: 1, left: 1001 },
    revlog: { type: 1, ivl: -600, lastIvl: 10, factor: 2300 },
  },
  {
    why: 'lapse.minInt 3 raises the lapse interval: max(3, round(10 · 0.1)) = 3',
    before: reviewCard(),
    rating: 1,
    preset: preset({ lapse: { mult: 0.1, minInt: 3 } }),
    after: { type: 3, queue: 1, due: NOW_S + 600, ivl: 3, factor: 2300, reps: 6, lapses: 1, left: 1001 },
    revlog: { type: 1, ivl: -600, lastIvl: 10, factor: 2300 },
  },
  {
    why: 'no relearning steps: stays in review, due = today + lapse interval',
    before: reviewCard(),
    rating: 1,
    preset: preset({ lapse: { delays: [], mult: 0.5 } }),
    after: { type: 2, queue: 2, due: TODAY + 5, ivl: 5, factor: 2300, reps: 6, lapses: 1, left: 0 },
    revlog: { type: 1, ivl: 5, lastIvl: 10, factor: 2300 },
  },
  {
    why: 'a 1-day relearning step puts the card into queue 3',
    before: reviewCard(),
    rating: 1,
    preset: preset({ lapse: { delays: [1440] } }),
    after: { type: 3, queue: 3, due: TODAY + 1, ivl: 1, factor: 2300, reps: 6, lapses: 1, left: 1001 },
    revlog: { type: 1, ivl: 1, lastIvl: 10, factor: 2300 },
  },
];

const relearning = reviewCard({ type: 3, queue: 1, due: NOW_S, ivl: 5, factor: 2300, reps: 6, lapses: 1, left: 1001 });

/** TC-024 relearning (BR-030, BR-033). */
export const RELEARNING: AnswerRow[] = [
  {
    why: 'Good on the last relearning step: graduates with the lapse interval (ivl 5)',
    before: relearning,
    rating: 3,
    after: { type: 2, queue: 2, due: TODAY + 5, ivl: 5, factor: 2300, reps: 7, lapses: 1, left: 0 },
    revlog: { type: 2, ivl: 5, lastIvl: -600, factor: 2300 },
  },
  {
    why: 'Easy graduates with lapse interval + 1',
    before: relearning,
    rating: 4,
    after: { type: 2, queue: 2, due: TODAY + 6, ivl: 6, factor: 2300, reps: 7, lapses: 1, left: 0 },
    revlog: { type: 2, ivl: 6, lastIvl: -600, factor: 2300 },
  },
  {
    why: 'Again during relearning: back to step 0; no new lapse, ease unchanged',
    before: relearning,
    rating: 1,
    after: { type: 3, queue: 1, due: NOW_S + 600, ivl: 5, factor: 2300, reps: 7, lapses: 1, left: 1001 },
    revlog: { type: 2, ivl: -600, lastIvl: -600, factor: 2300 },
  },
  {
    why: 'Hard on the only relearning step: min(10 · 1.5, 10 + 1 day) = 15 min',
    before: relearning,
    rating: 2,
    after: { type: 3, queue: 1, due: NOW_S + 900, ivl: 5, factor: 2300, reps: 7, lapses: 1, left: 1001 },
    revlog: { type: 2, ivl: -900, lastIvl: -600, factor: 2300 },
  },
  {
    why: 'two relearning steps, Good on step 0 moves to step 1 (30 min)',
    before: reviewCard({ type: 3, queue: 1, due: NOW_S, ivl: 5, factor: 2300, reps: 6, lapses: 1, left: 2002 }),
    rating: 3,
    preset: preset({ lapse: { delays: [10, 30] } }),
    after: { type: 3, queue: 1, due: NOW_S + 1800, ivl: 5, factor: 2300, reps: 7, lapses: 1, left: 1001 },
    revlog: { type: 2, ivl: -1800, lastIvl: -600, factor: 2300 },
  },
];
