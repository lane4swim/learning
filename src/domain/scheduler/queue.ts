// v3 queue (BR-020…BR-026, FR-068, FR-073, FR-090, FR-091): selection, nested limits, display
// order, sibling rules and learn-ahead. Counts are the counts of this queue (BR-025).
import type { Card, Deck, Preset } from '../model/types';
import { DEFAULT_PARAMS, resolveParams } from './fsrs/params';
import { createLimits, deckTree, newIgnoresReviewLimit, presetOfDeck, type DeckTree } from './limits';
import {
  NEW_GATHER,
  NEW_SORT,
  REVIEW_ORDER,
  byId,
  compareDeckNames,
  hash01,
  mix,
  orderOptions,
  thenBy,
  type CardCompare,
  type OrderOptions,
} from './order';

export interface QueueInput {
  /** The deck the session or count is for; its subtree is studied (BR-020). */
  rootDeckId: number;
  /** All decks of the collection (at least the root's ancestors and subtree). */
  decks: readonly Deck[];
  presets: readonly Preset[];
  /** Candidate cards of the subtree; cards outside it or not in queue 0…3 are ignored. */
  cards: readonly Card[];
  today: number;
  /** Epoch ms. */
  nowMs: number;
  /** Learn-ahead limit, seconds (config.collapseTime). */
  collapseTime: number;
  /** FSRS on: "relative overdueness" orders by retrievability. */
  fsrs?: boolean;
}

export type EntryKind = 'new' | 'review' | 'interday';

export interface QueueEntry {
  card: Card;
  kind: EntryKind;
}

export interface StudyQueue {
  rootDeckId: number;
  today: number;
  collapseTime: number;
  /** Interday learning, reviews and new cards in study order (BR-022). */
  main: QueueEntry[];
  /** Intraday learning cards (queue 1), by due time; shown when due (FR-073). */
  learning: Card[];
  /** New cards per deck left out for a gathered sibling while the limits had room (for loaders). */
  newSkippedBySibling: Record<number, number>;
}

export interface Counts {
  new: number;
  learn: number;
  review: number;
}

export interface BuryOptions {
  new: boolean;
  review: boolean;
  interday: boolean;
}

export function buryOptions(preset: Preset | undefined): BuryOptions {
  return {
    new: preset?.new.bury ?? false,
    review: preset?.rev.bury ?? false,
    interday: preset?.buryInterdayLearning ?? false,
  };
}

const byDue: CardCompare = (a, b) => a.due - b.due;

function randomBy(salt: number, key: (c: Card) => number = (c) => c.id): CardCompare {
  return (a, b) => hash01(key(a), salt) - hash01(key(b), salt);
}

function deckOrder(tree: DeckTree): CardCompare {
  const rank = new Map([...tree.byId.values()].sort(compareDeckNames).map((d, i) => [d.id, i] as const));
  return (a, b) => (rank.get(a.did) ?? 0) - (rank.get(b.did) ?? 0);
}

/** Days since the last review, from the SM-2 fields (due − ivl is the day of the last review). */
function elapsedDays(card: Card, today: number): number {
  return Math.max(0, today - (card.due - card.ivl));
}

function retrievabilityOrder(input: QueueInput, presetOf: (c: Card) => Preset | undefined): CardCompare {
  if (input.fsrs) {
    const retrievability = (card: Card): number => {
      const s = card.fsrs?.s;
      if (s === undefined || s <= 0) return 1;
      const preset = presetOf(card);
      const w = preset ? resolveParams(preset).w : DEFAULT_PARAMS;
      const decay = -(w[20] ?? 0.5);
      const factor = Math.pow(0.9, 1 / decay) - 1;
      return Math.pow(1 + (factor * elapsedDays(card, input.today)) / s, decay);
    };
    return (a, b) => retrievability(a) - retrievability(b);
  }
  // SM-2 relative overdueness: elapsed / ivl, most overdue first.
  const overdue = (card: Card) => elapsedDays(card, input.today) / Math.max(1, card.ivl);
  return (a, b) => overdue(b) - overdue(a);
}

function reviewCompare(
  input: QueueInput,
  options: OrderOptions,
  tree: DeckTree,
  presetOf: (c: Card) => Preset | undefined,
): CardCompare {
  switch (options.reviewOrder) {
    case REVIEW_ORDER.DUE_THEN_DECK:
      return thenBy(byDue, deckOrder(tree), randomBy(input.today), byId);
    case REVIEW_ORDER.INTERVALS_ASCENDING:
      return thenBy((a, b) => a.ivl - b.ivl, byDue, byId);
    case REVIEW_ORDER.INTERVALS_DESCENDING:
      return thenBy((a, b) => b.ivl - a.ivl, byDue, byId);
    case REVIEW_ORDER.RETRIEVABILITY_ASCENDING:
      return thenBy(retrievabilityOrder(input, presetOf), byDue, byId);
    default:
      return thenBy(byDue, randomBy(input.today), byId);
  }
}

function newGatherCompare(input: QueueInput, options: OrderOptions, tree: DeckTree): CardCompare {
  const position = thenBy(byDue, (a, b) => a.ord - b.ord, byId);
  switch (options.newGather) {
    case NEW_GATHER.ASCENDING_POSITION:
      return position;
    case NEW_GATHER.RANDOM_NOTES:
      return thenBy(
        randomBy(input.today, (c) => c.nid),
        (a, b) => a.nid - b.nid,
        (a, b) => a.ord - b.ord,
        byId,
      );
    case NEW_GATHER.RANDOM_CARDS:
      return thenBy(randomBy(input.today), byId);
    default:
      return thenBy(deckOrder(tree), position);
  }
}

function sortNew(cards: Card[], options: OrderOptions, today: number): Card[] {
  if (options.newSort === NEW_SORT.TEMPLATE) {
    return cards
      .map((card, i) => ({ card, i }))
      .sort((a, b) => a.card.ord - b.card.ord || a.i - b.i)
      .map((x) => x.card);
  }
  if (options.newSort === NEW_SORT.RANDOM) return [...cards].sort(thenBy(randomBy(today + 0x5eed), byId));
  return cards;
}

/** BR-020…BR-024: gathers the cards of the root deck's subtree and puts them in study order. */
export function buildQueue(input: QueueInput): StudyQueue {
  const tree = deckTree(input.decks);
  const presets = new Map(input.presets.map((p) => [p.id, p] as const));
  const root = tree.byId.get(input.rootDeckId);
  const rootPreset = presetOfDeck(root, presets) ?? presets.get(1);
  const options = orderOptions(rootPreset);
  const inSubtree = new Set(tree.subtree(input.rootDeckId).map((d) => d.id));
  const homeDeck = (card: Card) => (card.odid !== 0 ? card.odid : card.did);
  const presetOf = (card: Card) => presetOfDeck(tree.byId.get(homeDeck(card)), presets) ?? rootPreset;
  const limits = createLimits(tree, presets, input.today, newIgnoresReviewLimit(rootPreset));

  const learning: Card[] = [];
  const interday: Card[] = [];
  const reviews: Card[] = [];
  const news: Card[] = [];
  for (const card of input.cards) {
    if (!inSubtree.has(card.did)) continue;
    if (card.queue === 1) learning.push(card);
    else if (card.queue === 3 && card.due <= input.today) interday.push(card);
    else if (card.queue === 2 && card.due <= input.today) reviews.push(card);
    else if (card.queue === 0) news.push(card);
  }

  // BR-024: with the bury options on, a note shows one card a day; intraday learning always shows.
  const seen = new Set<number>();
  const skipped: Record<number, number> = {};
  learning.sort(thenBy(byDue, byId));
  for (const card of learning) seen.add(card.nid);
  const gather = (cards: Card[], kind: EntryKind, bury: (o: BuryOptions) => boolean): Card[] => {
    const taken: Card[] = [];
    for (const card of cards) {
      if (bury(buryOptions(presetOf(card))) && seen.has(card.nid)) {
        // Only a sibling that the limits had room for hides a card a loader should still read (#61).
        if (kind === 'new' && limits.newBudget(card.did) > 0) skipped[card.did] = (skipped[card.did] ?? 0) + 1;
        continue;
      }
      if (!limits.take(card.did, kind === 'new' ? 'new' : 'review')) continue;
      seen.add(card.nid);
      taken.push(card);
    }
    return taken;
  };

  const takenInterday = gather(
    [...interday].sort(thenBy(byDue, randomBy(input.today), byId)),
    'interday',
    (o) => o.interday,
  );
  const takenReviews = gather(
    [...reviews].sort(reviewCompare(input, options, tree, presetOf)),
    'review',
    (o) => o.review,
  );
  const takenNew = sortNew(
    gather([...news].sort(newGatherCompare(input, options, tree)), 'new', (o) => o.new),
    options,
    input.today,
  );

  const entries = (cards: Card[], kind: EntryKind): QueueEntry[] => cards.map((card) => ({ card, kind }));
  const reviewPart = mix(entries(takenReviews, 'review'), entries(takenInterday, 'interday'), options.interdayMix);
  return {
    rootDeckId: input.rootDeckId,
    today: input.today,
    collapseTime: input.collapseTime,
    main: mix(reviewPart, entries(takenNew, 'new'), options.newMix),
    learning,
    newSkippedBySibling: skipped,
  };
}

/** BR-025: new / learning / review counts of a queue at `nowMs`. */
export function queueCounts(queue: StudyQueue, nowMs: number): Counts {
  const horizon = nowMs / 1000 + queue.collapseTime;
  const counts: Counts = { new: 0, learn: queue.learning.filter((c) => c.due <= horizon).length, review: 0 };
  for (const entry of queue.main) {
    if (entry.kind === 'new') counts.new += 1;
    else if (entry.kind === 'interday') counts.learn += 1;
    else counts.review += 1;
  }
  return counts;
}

/** Counts for a deck (SCR-001/004): the counts of the queue a session would study (BR-025). */
export function deckCounts(input: QueueInput): Counts {
  return queueCounts(buildQueue(input), input.nowMs);
}

export type NextCard =
  { kind: 'card'; card: Card; source: 'learning' | EntryKind } | { kind: 'wait'; waitUntil: number } | { kind: 'done' };

/**
 * The card to show at `nowMs` (BR-022, BR-012, BR-024): a due learning card, else the next main
 * card, else a learning card due within collapseTime (learn-ahead). `lastCardId` is not shown
 * twice in a row unless it is the only card left. With only later learning cards left, the
 * result says when the first one can be shown (epoch ms).
 */
export function nextCard(queue: StudyQueue, nowMs: number, lastCardId?: number): NextCard {
  const now = nowMs / 1000;
  const horizon = now + queue.collapseTime;
  const candidates: Array<{ card: Card; source: 'learning' | EntryKind }> = [
    ...queue.learning.filter((c) => c.due <= now).map((card) => ({ card, source: 'learning' as const })),
    ...queue.main.map((e) => ({ card: e.card, source: e.kind })),
    ...queue.learning
      .filter((c) => c.due > now && c.due <= horizon)
      .map((card) => ({ card, source: 'learning' as const })),
  ];
  const pick = candidates.find((c) => c.card.id !== lastCardId) ?? candidates[0];
  if (pick) return { kind: 'card', card: pick.card, source: pick.source };
  const first = queue.learning[0];
  if (first) return { kind: 'wait', waitUntil: (first.due - queue.collapseTime) * 1000 };
  return { kind: 'done' };
}

/**
 * The queue after `answered` (the card as written by the answer) was answered: the card leaves
 * the queue, returns to the learning queue if it is in intraday learning, and siblings covered by
 * `bury` (the answered card's preset, BR-026) leave the queue for the day.
 */
export function afterAnswer(queue: StudyQueue, answered: Card, bury: BuryOptions): StudyQueue {
  const buried = (entry: QueueEntry): boolean =>
    entry.card.nid === answered.nid &&
    ((entry.kind === 'new' && bury.new) ||
      (entry.kind === 'review' && bury.review) ||
      (entry.kind === 'interday' && bury.interday));
  const main = queue.main.filter((e) => e.card.id !== answered.id && !buried(e));
  const learning = queue.learning.filter((c) => c.id !== answered.id);
  if (answered.queue === 1) {
    learning.push(answered);
    learning.sort(thenBy(byDue, byId));
  }
  return { ...queue, main, learning };
}
