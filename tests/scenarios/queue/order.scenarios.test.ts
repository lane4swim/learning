// TC-150: order options of §11.2.6 and the BR-022/023 defaults (FR-091, AC-IU-020-4; plan IU-020).
// Encodings are Anki's (src/domain/scheduler/order.ts); expected sequences are derived by hand.
import { describe, expect, it } from 'vitest';
import type { Card } from '../../../src/domain/model/types';
import { buildQueue } from '../../../src/domain/scheduler/queue';
import { MIX, NEW_GATHER, NEW_SORT, REVIEW_ORDER } from '../../../src/domain/scheduler/order';
import { TODAY, card, deck, input, preset, type PresetSpec } from './fixtures';

const X = 20;
const Y = 21;
const Z = 22;
const DECKS = [deck(Z, 'X::Z'), deck(X, 'X'), deck(Y, 'X::Y')];

// New cards: label → card. Positions (due) and template ords chosen so each order differs.
const NEW: Record<string, Card> = {
  n1: card(101, X, 'new', 5, { ord: 0, nid: 1 }),
  n2: card(102, X, 'new', 2, { ord: 1, nid: 2 }),
  n3: card(103, Y, 'new', 1, { ord: 0, nid: 3 }),
  n4: card(104, Y, 'new', 1, { ord: 1, nid: 3 }),
  n5: card(105, Z, 'new', 3, { ord: 0, nid: 4 }),
};

// Reviews: due and ivl chosen so every review order gives a different sequence.
// elapsed = ivl + (TODAY − due): r1 13, r2 3, r3 32, r4 5, r5 8.
const REV: Record<string, Card> = {
  r1: card(201, X, 'review', TODAY - 3, { ivl: 10, nid: 11, fsrs: { s: 26, d: 5 } }),
  r2: card(202, Y, 'review', TODAY - 1, { ivl: 2, nid: 12, fsrs: { s: 1, d: 5 } }),
  r3: card(203, Z, 'review', TODAY - 2, { ivl: 30, nid: 13, fsrs: { s: 320, d: 5 } }),
  r4: card(204, X, 'review', TODAY, { ivl: 5, nid: 14, fsrs: { s: 2.5, d: 5 } }),
  r5: card(205, X, 'review', TODAY - 1, { ivl: 7, nid: 15, fsrs: { s: 8, d: 5 } }),
};

const INTERDAY: Record<string, Card> = {
  i1: card(301, X, 'interday', TODAY - 1, { nid: 21 }),
  i2: card(302, Y, 'interday', TODAY, { nid: 22 }),
};

const LABEL = new Map<number, string>(
  Object.entries({ ...NEW, ...REV, ...INTERDAY }).map(([label, c]) => [c.id, label] as const),
);

function sequence(spec: PresetSpec, cards: Card[], fsrs = false): string[] {
  const queueInput = { ...input(X, DECKS, [preset(1, spec)], cards), fsrs };
  return buildQueue(queueInput).main.map((e) => LABEL.get(e.card.id) ?? String(e.card.id));
}

const news = Object.values(NEW);
const reviews = [REV.r1, REV.r2, REV.r3, REV.r4].filter((c): c is Card => c !== undefined);

interface Row {
  why: string;
  spec: PresetSpec;
  cards: Card[];
  fsrs?: boolean;
  expected: string[];
}

const ROWS: Row[] = [
  {
    why: 'default new gather (deck): decks in name order X, X::Y, X::Z, positions ascending, ties by id',
    spec: {},
    cards: news,
    expected: ['n2', 'n1', 'n3', 'n4', 'n5'],
  },
  {
    why: 'new gather ascending position across decks',
    spec: { newGatherPriority: NEW_GATHER.ASCENDING_POSITION },
    cards: news,
    expected: ['n3', 'n4', 'n2', 'n5', 'n1'],
  },
  {
    why: 'new sort "card template, then gathered order"',
    spec: { newSortOrder: NEW_SORT.TEMPLATE },
    cards: news,
    expected: ['n1', 'n3', 'n5', 'n2', 'n4'],
  },
  {
    why: 'new sort "gathered order" given explicitly equals the default',
    spec: { newSortOrder: NEW_SORT.GATHERED },
    cards: news,
    expected: ['n2', 'n1', 'n3', 'n4', 'n5'],
  },
  {
    why: 'default review order (due date then random): unique due dates',
    spec: {},
    cards: reviews,
    expected: ['r1', 'r3', 'r2', 'r4'],
  },
  {
    why: 'review order due date then deck: r5 (X) before r2 (X::Y) on the same day',
    spec: { reviewOrder: REVIEW_ORDER.DUE_THEN_DECK },
    cards: Object.values(REV),
    expected: ['r1', 'r3', 'r5', 'r2', 'r4'],
  },
  {
    why: 'review order ascending intervals',
    spec: { reviewOrder: REVIEW_ORDER.INTERVALS_ASCENDING },
    cards: Object.values(REV),
    expected: ['r2', 'r4', 'r5', 'r1', 'r3'],
  },
  {
    why: 'review order descending intervals',
    spec: { reviewOrder: REVIEW_ORDER.INTERVALS_DESCENDING },
    cards: Object.values(REV),
    expected: ['r3', 'r1', 'r5', 'r4', 'r2'],
  },
  {
    why: 'relative overdueness (SM-2): elapsed / ivl descending = 1.5, 1.3, 1.14, 1.07, 1.0',
    spec: { reviewOrder: REVIEW_ORDER.RETRIEVABILITY_ASCENDING },
    cards: Object.values(REV),
    expected: ['r2', 'r1', 'r5', 'r3', 'r4'],
  },
  {
    why: 'retrievability ascending (FSRS): elapsed / S = 3, 2, 1, 0.5, 0.1',
    spec: { reviewOrder: REVIEW_ORDER.RETRIEVABILITY_ASCENDING },
    cards: Object.values(REV),
    fsrs: true,
    expected: ['r2', 'r4', 'r5', 'r1', 'r3'],
  },
  {
    why: 'default new/review mix spreads 2 new cards evenly over 4 reviews',
    spec: {},
    cards: [...reviews, NEW.n1, NEW.n2].filter((c): c is Card => c !== undefined),
    expected: ['r1', 'n2', 'r3', 'r2', 'n1', 'r4'],
  },
  {
    why: 'new after reviews',
    spec: { newMix: MIX.AFTER_REVIEWS },
    cards: [...reviews, NEW.n1, NEW.n2].filter((c): c is Card => c !== undefined),
    expected: ['r1', 'r3', 'r2', 'r4', 'n2', 'n1'],
  },
  {
    why: 'new before reviews',
    spec: { newMix: MIX.BEFORE_REVIEWS },
    cards: [...reviews, NEW.n1, NEW.n2].filter((c): c is Card => c !== undefined),
    expected: ['n2', 'n1', 'r1', 'r3', 'r2', 'r4'],
  },
  {
    why: 'default interday-learning mix spreads interday cards (by due) over reviews',
    spec: {},
    cards: [...reviews, ...Object.values(INTERDAY)],
    expected: ['r1', 'i1', 'r3', 'r2', 'i2', 'r4'],
  },
  {
    why: 'interday learning after reviews',
    spec: { interdayLearningMix: MIX.AFTER_REVIEWS },
    cards: [...reviews, ...Object.values(INTERDAY)],
    expected: ['r1', 'r3', 'r2', 'r4', 'i1', 'i2'],
  },
  {
    why: 'interday learning before reviews, new after both',
    spec: { interdayLearningMix: MIX.BEFORE_REVIEWS, newMix: MIX.AFTER_REVIEWS },
    cards: [...reviews, ...Object.values(INTERDAY), NEW.n5].filter((c): c is Card => c !== undefined),
    expected: ['i1', 'i2', 'r1', 'r3', 'r2', 'r4', 'n5'],
  },
  {
    why: 'an encoding outside the R1 subset falls back to the default',
    spec: { reviewOrder: 99, newGatherPriority: 99, newSortOrder: 99, newMix: 99 },
    cards: news,
    expected: ['n2', 'n1', 'n3', 'n4', 'n5'],
  },
];

describe('TC-150 display order options (§11.2.6, BR-022, BR-023)', () => {
  it.each(ROWS)('$why', ({ spec, cards, fsrs, expected }) => {
    expect(sequence(spec, cards, fsrs)).toEqual(expected);
  });

  describe('random orders', () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      card(400 + i, i % 2 === 0 ? X : Y, 'new', i + 1, { nid: 500 + Math.floor(i / 3), ord: i % 3 }),
    );
    const gathered = sequence({}, many);
    const cases: Array<[string, PresetSpec]> = [
      ['random notes', { newGatherPriority: NEW_GATHER.RANDOM_NOTES }],
      ['random cards', { newGatherPriority: NEW_GATHER.RANDOM_CARDS }],
      ['random sort', { newSortOrder: NEW_SORT.RANDOM }],
    ];

    it.each(cases)('%s: a permutation that is stable within the day', (_, spec) => {
      const first = sequence(spec, many);
      expect(first).not.toEqual(gathered);
      expect([...first].sort()).toEqual([...gathered].sort());
      expect(sequence(spec, many)).toEqual(first);
    });

    it('random notes keeps the cards of one note together, in template order', () => {
      const queueInput = input(X, DECKS, [preset(1, { newGatherPriority: NEW_GATHER.RANDOM_NOTES })], many);
      const order = buildQueue(queueInput).main.map((e) => e.card);
      for (let i = 1; i < order.length; i += 1) {
        const prev = order[i - 1];
        const cur = order[i];
        if (prev && cur && prev.nid === cur.nid) expect(cur.ord).toBeGreaterThan(prev.ord);
      }
      const notes = order.map((c) => c.nid).filter((nid, i, all) => i === 0 || all[i - 1] !== nid);
      expect(new Set(notes).size).toBe(notes.length);
    });

    it('a different day gives a different random order', () => {
      const spec = { newGatherPriority: NEW_GATHER.RANDOM_CARDS };
      const today = buildQueue(input(X, DECKS, [preset(1, spec)], many)).main.map((e) => e.card.id);
      const tomorrow = buildQueue({ ...input(X, DECKS, [preset(1, spec)], many), today: TODAY + 1 }).main.map(
        (e) => e.card.id,
      );
      expect(tomorrow).not.toEqual(today);
    });
  });
});
