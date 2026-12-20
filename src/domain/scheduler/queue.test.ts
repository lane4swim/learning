// TC-033 learn-ahead (BR-012, FR-073, AC-IU-020-3) and TC-151 sibling rules (BR-024, BR-026,
// AC-IU-020-5); plan IU-020.
import { describe, expect, it } from 'vitest';
import type { Card } from '../model/types';
import { COLLAPSE, NOW, NOW_S, TODAY, card, deck, input, preset } from '../../../tests/scenarios/queue/fixtures';
import { afterAnswer, buildQueue, buryOptions, nextCard, queueCounts, type StudyQueue } from './queue';

const DID = 1;
const DECKS = [deck(DID, 'Default')];

function queueOf(cards: Card[], spec: Parameters<typeof preset>[1] = {}, nowMs = NOW): StudyQueue {
  return buildQueue(input(DID, DECKS, [preset(1, spec)], cards, nowMs));
}

function idOf(next: ReturnType<typeof nextCard>): number | string {
  return next.kind === 'card' ? next.card.id : next.kind;
}

describe('TC-033 learn-ahead (BR-012, FR-073)', () => {
  const soon = card(1, DID, 'learn', NOW_S + 600);
  const later = card(2, DID, 'learn', NOW_S + 3000);
  const review = card(3, DID, 'review', TODAY);

  it('shows an intraday learning card due within collapseTime when nothing else is left', () => {
    const next = nextCard(queueOf([later, soon]), NOW);
    expect(next).toMatchObject({ kind: 'card', card: { id: 1 }, source: 'learning' });
  });

  it('does not learn ahead while other cards are available', () => {
    expect(idOf(nextCard(queueOf([soon, review]), NOW))).toBe(3);
  });

  it('shows a learning card first once it is due', () => {
    const due = card(4, DID, 'learn', NOW_S - 10);
    expect(idOf(nextCard(queueOf([due, review]), NOW))).toBe(4);
  });

  it('returns a waitUntil time when only cards beyond collapseTime remain', () => {
    expect(nextCard(queueOf([later]), NOW)).toEqual({ kind: 'wait', waitUntil: (later.due - COLLAPSE) * 1000 });
  });

  it('is done when nothing is left', () => {
    expect(nextCard(queueOf([]), NOW)).toEqual({ kind: 'done' });
  });

  it('counts intraday learning cards due within collapseTime only', () => {
    expect(queueCounts(queueOf([soon, later, review]), NOW)).toEqual({ new: 0, learn: 1, review: 1 });
    expect(queueCounts(queueOf([soon, later, review]), NOW + 2000_000)).toEqual({ new: 0, learn: 2, review: 1 });
  });
});

describe('TC-151 siblings and repeats (BR-024, BR-026)', () => {
  // note 50: a new card, a review card and an interday learning card
  const sibNew = card(11, DID, 'new', 1, { nid: 50, ord: 0 });
  const sibReview = card(12, DID, 'review', TODAY, { nid: 50, ord: 1 });
  const sibInterday = card(13, DID, 'interday', TODAY, { nid: 50, ord: 2 });
  const other = card(14, DID, 'review', TODAY - 1, { nid: 60 });

  const ids = (q: StudyQueue) => q.main.map((e) => e.card.id).sort((a, b) => a - b);

  it('with bury options off, all due siblings are queued', () => {
    expect(ids(queueOf([sibNew, sibReview, sibInterday, other]))).toEqual([11, 12, 13, 14]);
  });

  it('with bury options on, only the first gathered sibling of a note is queued', () => {
    const q = queueOf([sibNew, sibReview, sibInterday, other], {
      buryNew: true,
      buryReviews: true,
      buryInterday: true,
    });
    // interday learning is gathered before reviews and new cards
    expect(ids(q)).toEqual([13, 14]);
    expect(queueCounts(q, NOW)).toEqual({ new: 0, learn: 1, review: 1 });
  });

  it('each bury option covers only its kind of sibling', () => {
    expect(ids(queueOf([sibNew, sibReview, other], { buryNew: true }))).toEqual([12, 14]);
    expect(ids(queueOf([sibNew, sibReview, sibInterday, other], { buryReviews: true }))).toEqual([11, 13, 14]);
  });

  it('reports a new card skipped for a sibling only while the limits had room for it (#61)', () => {
    // Notes 70…79: an intraday learning card and a new sibling each; bury new on.
    const learning = Array.from({ length: 10 }, (_, i) => card(100 + i, DID, 'learn', NOW_S - 5, { nid: 70 + i }));
    const news = Array.from({ length: 10 }, (_, i) => card(200 + i, DID, 'new', i + 1, { nid: 70 + i, ord: 1 }));
    const reviews = Array.from({ length: 3 }, (_, i) => card(300 + i, DID, 'review', TODAY, { nid: 400 + i }));

    // Room for new cards: each skipped sibling is reported, so a loader reads further.
    expect(queueOf([...learning, ...news], { buryNew: true, newPerDay: 5 }).newSkippedBySibling).toEqual({
      [DID]: 10,
    });
    // The reviews use up the review limit that new cards also count against: no new card could be
    // taken, so a skipped sibling is no reason to read more new cards.
    const full = queueOf([...learning, ...news, ...reviews], { buryNew: true, newPerDay: 5, revPerDay: 3 });
    expect(queueCounts(full, NOW).new).toBe(0);
    expect(full.newSkippedBySibling).toEqual({});
  });

  it('an intraday learning card is always shown and keeps its siblings out with bury on', () => {
    const learning = card(15, DID, 'learn', NOW_S - 5, { nid: 50 });
    const q = queueOf([learning, sibReview, other], { buryReviews: true });
    expect(q.learning.map((c) => c.id)).toEqual([15]);
    expect(ids(q)).toEqual([14]);
  });

  it('after answering, siblings covered by the bury options leave the queue for the day', () => {
    const q = queueOf([sibNew, sibReview, sibInterday, other]);
    const answered: Card = { ...sibReview, due: TODAY + 10, ivl: 10 };
    const bury = buryOptions(preset(1, { buryNew: true, buryReviews: true, buryInterday: false }));
    const after = afterAnswer(q, answered, bury);
    expect(ids(after)).toEqual([13, 14]);
    for (let i = 0; i < 4; i += 1) {
      const next = nextCard(after, NOW);
      if (next.kind !== 'card') break;
      expect([11, 12]).not.toContain(next.card.id);
    }
  });

  it('a card answered into intraday learning returns to the learning queue', () => {
    const q = queueOf([sibNew, other]);
    const answered: Card = { ...sibNew, type: 1, queue: 1, due: NOW_S + 60 };
    const after = afterAnswer(q, answered, buryOptions(preset(1)));
    expect(after.learning.map((c) => c.id)).toEqual([11]);
    expect(ids(after)).toEqual([14]);
  });

  it('never shows the same card twice in a row unless it is the only one left', () => {
    const learning: Card = card(16, DID, 'learn', NOW_S - 1);
    const q = queueOf([learning, other]);
    expect(idOf(nextCard(q, NOW, 16))).toBe(14);
    expect(idOf(nextCard(q, NOW))).toBe(16);
    expect(idOf(nextCard(queueOf([learning]), NOW, 16))).toBe(16);
  });

  it('the queue is not mutated by afterAnswer', () => {
    const q = queueOf([sibNew, sibReview, other]);
    const before = JSON.stringify(q);
    afterAnswer(q, { ...sibNew, queue: 1, type: 1, due: NOW_S + 60 }, buryOptions(preset(1, { buryReviews: true })));
    expect(JSON.stringify(q)).toBe(before);
  });
});
