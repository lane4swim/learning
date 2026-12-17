// Scenario tables for FSRS answers (plan IU-023; spec BR-037…BR-039, D-36; TC-028…TC-031).
// Reference values come from ts-fsrs 5.4.2 (FSRS-6.0, ADR-007) with the default parameters,
// short-term on and fuzz off. They were produced with this snippet (CommonJS, Node 24):
//
//   const { FSRSAlgorithm, generatorParameters } = require('ts-fsrs');
//   const alg = (dr = 0.9) => new FSRSAlgorithm(generatorParameters({
//     request_retention: dr, maximum_interval: 36500, enable_fuzz: false, enable_short_term: true }));
//   const a = alg(dr);
//   const next = a.next_state(state /* null for a new card */, elapsedDays, grade);
//   console.log(next.stability, next.difficulty, a.next_interval(next.stability, 0));
//
// Common inputs (tests/scenarios/sched/fixtures.ts): today = 100, NOW_S = answer time,
// stock preset (new.delays [1, 10], lapse.delays [10], desiredRetention 0.9). Fuzz has no
// offset (r = 0.5). `lrt` = NOW_S − t days gives t elapsed scheduler days.
import type { Card, Preset } from '../../../src/domain/model/types';
import type { Rating } from '../../../src/domain/scheduler/answer';
import { card, NOW_S, preset, reviewCard, TODAY } from '../sched/fixtures';

const DAY = 86_400;

export interface FsrsRow {
  why: string;
  before: Card;
  rating: Rating;
  preset?: Preset;
  /** Expected memory state after the answer (ts-fsrs values). */
  s: number;
  d: number;
  /** Expected card fields after the answer. */
  after: Partial<Pick<Card, 'type' | 'queue' | 'due' | 'ivl' | 'factor' | 'lapses' | 'left'>>;
}

function withState(c: Card, s: number, d: number, days: number): Card {
  return { ...c, fsrs: { s, d, dr: 0.9, lrt: NOW_S - days * DAY } };
}

const review = (s: number, d: number, t: number, change: Partial<Card> = {}): Card =>
  withState(reviewCard({ ivl: Math.round(s), ...change }), s, d, t);

/** TC-028 initial state (first answer of a new card). */
export const INITIAL: FsrsRow[] = [
  {
    why: 'Again: S0(1) = w0, D0(1) = w4; stays in learning step 0',
    before: card(),
    rating: 1,
    s: 0.212,
    d: 6.4133,
    after: { type: 1, queue: 1, due: NOW_S + 60, factor: 0 },
  },
  {
    why: 'Hard: S0(2) = w1, D0(2) = w4 − e^w5 + 1',
    before: card(),
    rating: 2,
    s: 1.2931,
    d: 5.11217071,
    after: { type: 1, queue: 1, due: NOW_S + 330 },
  },
  {
    why: 'Good: S0(3) = w2; next learning step',
    before: card(),
    rating: 3,
    s: 2.3065,
    d: 2.11810397,
    after: { type: 1, queue: 1, due: NOW_S + 600 },
  },
  {
    why: 'Easy: S0(4) = w3, D0(4) clamped to 1; graduates with the FSRS interval round(8.2956) = 8',
    before: card(),
    rating: 4,
    s: 8.2956,
    d: 1,
    after: { type: 2, queue: 2, due: TODAY + 8, ivl: 8, factor: 2500 },
  },
];

/** TC-029 success (review, G ≥ 2). */
export const SUCCESS: FsrsRow[] = [
  {
    why: 'Hard after 10 days on S 10, D 5: hard penalty w15',
    before: review(10, 5, 10),
    rating: 2,
    s: 23.24687511,
    d: 6.66599536,
    after: { type: 2, queue: 2, ivl: 23, due: TODAY + 23, factor: 2500 },
  },
  {
    why: 'Good after 10 days on S 10, D 5',
    before: review(10, 5, 10),
    rating: 3,
    s: 32.02672948,
    d: 4.99022837,
    after: { type: 2, queue: 2, ivl: 32, due: TODAY + 32, factor: 2500 },
  },
  {
    why: 'Easy after 10 days on S 10, D 5: easy bonus w16',
    before: review(10, 5, 10),
    rating: 4,
    s: 51.25386165,
    d: 3.31446137,
    after: { type: 2, queue: 2, ivl: 51, due: TODAY + 51, factor: 2500 },
  },
  {
    why: 'Good after 5 days on S 3.5, D 7.2',
    before: review(3.5, 7.2, 5),
    rating: 3,
    s: 10.92438504,
    d: 7.18802837,
    after: { ivl: 11, due: TODAY + 11 },
  },
  {
    why: 'Good after 20 days on S 10 (overdue: lower R, larger gain)',
    before: review(10, 5, 20),
    rating: 3,
    s: 44.69823249,
    d: 4.99022837,
    after: { ivl: 45, due: TODAY + 45 },
  },
  {
    why: 'desired retention 0.85 lengthens the interval: I(0.85, 32.0267) = 61',
    before: review(10, 5, 10),
    rating: 3,
    preset: { ...preset(), desiredRetention: 0.85 },
    s: 32.02672948,
    d: 4.99022837,
    after: { ivl: 61, due: TODAY + 61 },
  },
];

/** TC-030 lapse (review, G = 1). */
export const LAPSE: FsrsRow[] = [
  {
    why: 'Again after 10 days on S 10, D 5: relearning step 0; ivl = I(1.392) = 1; ease kept',
    before: review(10, 5, 10),
    rating: 1,
    s: 1.39198697,
    d: 8.34176237,
    after: { type: 3, queue: 1, due: NOW_S + 600, ivl: 1, factor: 2500, lapses: 1, left: 1001 },
  },
  {
    why: 'no relearning steps: stays in review with I(2.849) = 3',
    before: review(50, 8, 60, { ivl: 50 }),
    rating: 1,
    preset: preset({ lapse: { delays: [] } }),
    s: 2.84933934,
    d: 9.32784197,
    after: { type: 2, queue: 2, due: TODAY + 3, ivl: 3, factor: 2500, lapses: 1 },
  },
  {
    why: 'Again after 1 day on S 2, D 3',
    before: review(2, 3, 1),
    rating: 1,
    s: 0.51233947,
    d: 7.68437596,
    after: { type: 3, queue: 1, ivl: 1, lapses: 1 },
  },
];

const relearning = (s: number, d: number): Card =>
  withState(reviewCard({ type: 3, queue: 1, due: NOW_S, ivl: 1, factor: 2300, lapses: 1, left: 1001 }), s, d, 0);

/** TC-031 same-day (short-term) answers: t = 0. */
export const SAME_DAY: FsrsRow[] = [
  {
    why: 'Again the same day: S · e^(w17·(w18−2)) · S^(−w19); back to step 0',
    before: relearning(10, 5),
    rating: 1,
    s: 3.05124894,
    d: 8.34176237,
    after: { type: 3, queue: 1, due: NOW_S + 600, factor: 2300 },
  },
  {
    why: 'Hard the same day: the factor is at least 1, S stays 10 (D-36); stays on the step',
    before: relearning(10, 5),
    rating: 2,
    s: 10,
    d: 6.66599536,
    after: { type: 3, queue: 1, due: NOW_S + 900 },
  },
  {
    why: 'Good the same day: S stays 10 (D-36); graduates with I(10) = 10',
    before: relearning(10, 5),
    rating: 3,
    s: 10,
    d: 4.99022837,
    after: { type: 2, queue: 2, ivl: 10, due: TODAY + 10, factor: 2300, left: 0 },
  },
  {
    why: 'Easy the same day: graduates with I(15.534) = 16',
    before: relearning(10, 5),
    rating: 4,
    s: 15.53430795,
    d: 3.31446137,
    after: { type: 2, queue: 2, ivl: 16, due: TODAY + 16 },
  },
  {
    why: 'Good the same day on S 1: the factor 1.0507 is above 1 and applies',
    before: relearning(1, 5),
    rating: 3,
    s: 1.05072037,
    d: 4.99022837,
    after: { type: 2, queue: 2, ivl: 1, due: TODAY + 1 },
  },
];
