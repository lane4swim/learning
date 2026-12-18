// TC-032: deck counts with nested limits (BR-020, BR-021, BR-025, FR-090, AC-IU-020-2; plan IU-020).
// Expected counts are worked out by hand from BR-020/021 in the comments of each row.
import { describe, expect, it } from 'vitest';
import type { Card, Deck, Preset } from '../../../src/domain/model/types';
import { buildQueue, deckCounts, queueCounts } from '../../../src/domain/scheduler/queue';
import { NOW_S, TODAY, card, deck, input, preset } from './fixtures';

// Presets: P1 new 5 / rev 20, P2 new 2 / rev 4, P3 new 10 / rev 3.
const P1 = preset(1, { newPerDay: 5, revPerDay: 20 });
const P1_IGNORE = preset(1, { newPerDay: 5, revPerDay: 20, ignoreReviewLimit: true });
const P2 = preset(2, { newPerDay: 2, revPerDay: 4 });
const P3 = preset(3, { newPerDay: 10, revPerDay: 3 });

const A = 10;
const B = 11;
const D = 12;
const C = 13;
const E = 14;

interface DeckCounters {
  aNewToday?: number;
  aRevToday?: number;
}

function decks(counters: DeckCounters = {}): Deck[] {
  return [
    // A has studied 1 new card today (remaining new 4, review 20 − aRevToday).
    deck(A, 'A', 1, { newToday: [TODAY, counters.aNewToday ?? 1], revToday: [TODAY, counters.aRevToday ?? 0] }),
    // B's counter is from yesterday and is ignored (remaining new 2, review 4).
    deck(B, 'A::B', 2, { newToday: [TODAY - 1, 2] }),
    deck(D, 'A::B::D', 2),
    // C has studied 1 review today (remaining review 2).
    deck(C, 'A::C', 3, { revToday: [TODAY, 1] }),
    deck(E, 'E', 1),
  ];
}

let nextId = 1000;
function many(n: number, did: number, kind: 'new' | 'review' | 'interday'): Card[] {
  return Array.from({ length: n }, (_, i) => {
    nextId += 1;
    return card(nextId, did, kind, kind === 'new' ? i + 1 : TODAY - 1 - (i % 3));
  });
}

const CARDS: Card[] = [
  // A: 3 new, 4 reviews, 1 interday, 2 intraday (one due, one beyond collapseTime)
  ...many(3, A, 'new'),
  ...many(4, A, 'review'),
  ...many(1, A, 'interday'),
  card(1, A, 'learn', NOW_S - 60),
  card(2, A, 'learn', NOW_S + 3600),
  // not selected: suspended, buried, review due tomorrow
  card(3, A, 'review', TODAY - 5, { queue: -1 }),
  card(4, A, 'new', 1, { queue: -2 }),
  card(5, A, 'review', TODAY + 1),
  // A::B: 4 new, 3 reviews
  ...many(4, B, 'new'),
  ...many(3, B, 'review'),
  // A::B::D: 2 new, 2 reviews, 1 interday
  ...many(2, D, 'new'),
  ...many(2, D, 'review'),
  ...many(1, D, 'interday'),
  // A::C: 6 new, 5 reviews, 1 intraday due within collapseTime
  ...many(6, C, 'new'),
  ...many(5, C, 'review'),
  card(6, C, 'learn', NOW_S + 600),
  // E: 2 new, 1 review
  ...many(2, E, 'new'),
  ...many(1, E, 'review'),
];

interface Row {
  why: string;
  root: number;
  presets?: Preset[];
  counters?: DeckCounters;
  expected: { new: number; learn: number; review: number };
}

const ROWS: Row[] = [
  {
    why: 'A: reviews D 3 (cap 4) + B 3 → B cap 4; C 5 → cap 2; A own 5 → 11 ≤ 20; interday (A, D) first → learn 2 + intraday 2 (due, within collapse); review limit left on B and C is 0, so only A own new (3 ≤ A new 4)',
    root: A,
    expected: { new: 3, learn: 4, review: 9 },
  },
  {
    why: 'A::B: D 3 + B 3 = 6 → B cap 4 (interday 1, reviews 3); B review left 0 → no new',
    root: B,
    expected: { new: 0, learn: 1, review: 3 },
  },
  {
    why: 'A::B::D: interday 1 + reviews 2 within D 4; new capped by D review left 1',
    root: D,
    expected: { new: 1, learn: 1, review: 2 },
  },
  {
    why: 'A::C: 5 reviews → C cap 3 − 1 studied = 2; intraday due within collapseTime → learn 1; no review left → no new',
    root: C,
    expected: { new: 0, learn: 1, review: 2 },
  },
  {
    why: 'E: 1 review, 2 new (cap 5)',
    root: E,
    expected: { new: 2, learn: 0, review: 1 },
  },
  {
    why: 'A, new cards ignore the review limit: A own 3, then B 1 until A new 4 is used up',
    root: A,
    presets: [P1_IGNORE, P2, P3],
    expected: { new: 4, learn: 4, review: 9 },
  },
  {
    why: 'A studied 4 new today → A new left 1',
    root: A,
    counters: { aNewToday: 4 },
    expected: { new: 1, learn: 4, review: 9 },
  },
  {
    why: 'A studied 15 reviews today → A review left 5: interday 2, reviews 3; no review left → no new',
    root: A,
    counters: { aRevToday: 15 },
    expected: { new: 0, learn: 4, review: 3 },
  },
];

describe('TC-032 deck counts with nested limits (BR-020, BR-021)', () => {
  it.each(ROWS)('$why', ({ root, presets, counters, expected }) => {
    const queueInput = input(root, decks(counters), presets ?? [P1, P2, P3], CARDS);
    expect(deckCounts(queueInput)).toEqual(expected);
  });

  it('BR-025: counts are the counts of the queue that a session would study', () => {
    const queueInput = input(A, decks(), [P1, P2, P3], CARDS);
    const queue = buildQueue(queueInput);
    expect(queueCounts(queue, queueInput.nowMs)).toEqual(deckCounts(queueInput));
    expect(queue.main.filter((e) => e.kind === 'new')).toHaveLength(3);
  });
});
