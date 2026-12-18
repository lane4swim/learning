// Daily limits per deck and its ancestors (BR-021, FR-090). Every deck on the path from the
// top-level deck down to a card's deck caps the card; taking a card uses up one unit on each.
import type { DayCount, Deck, Preset } from '../model/types';

export const DEFAULT_PRESET_ID = 1;

export type LimitKind = 'new' | 'review';

/** Today's count of a `[day, count]` pair: a pair from another day counts as 0. */
export function studiedToday(pair: DayCount | undefined, today: number): number {
  return pair?.[0] === today ? pair[1] : 0;
}

/** The preset a deck uses (filtered decks have none); a missing preset falls back to preset 1. */
export function presetOfDeck(deck: Deck | undefined, presets: ReadonlyMap<number, Preset>): Preset | undefined {
  if (deck?.dyn !== 0) return undefined;
  return presets.get(deck.conf) ?? presets.get(DEFAULT_PRESET_ID);
}

/** "New cards ignore review limit" (Anki deck option, kept under `extra`). */
export function newIgnoresReviewLimit(preset: Preset | undefined): boolean {
  return preset?.extra?.newCardsIgnoreReviewLimit === true;
}

interface Remaining {
  new: number;
  review: number;
}

export interface DeckTree {
  byId: ReadonlyMap<number, Deck>;
  /** The decks from the top-level ancestor down to the deck itself. */
  path(deckId: number): readonly Deck[];
  /** The deck and all of its descendants. */
  subtree(deckId: number): readonly Deck[];
}

export function deckTree(decks: readonly Deck[]): DeckTree {
  const byId = new Map(decks.map((d) => [d.id, d] as const));
  const byName = new Map(decks.map((d) => [d.name.toLowerCase(), d] as const));
  const paths = new Map<number, Deck[]>();
  return {
    byId,
    path(deckId) {
      const cached = paths.get(deckId);
      if (cached) return cached;
      const deck = byId.get(deckId);
      if (!deck) return [];
      const parts = deck.name.toLowerCase().split('::');
      const path: Deck[] = [];
      for (let i = 1; i < parts.length; i += 1) {
        const ancestor = byName.get(parts.slice(0, i).join('::'));
        if (ancestor) path.push(ancestor);
      }
      path.push(deck);
      paths.set(deckId, path);
      return path;
    },
    subtree(deckId) {
      const root = byId.get(deckId);
      if (!root) return [];
      const prefix = `${root.name.toLowerCase()}::`;
      return decks.filter((d) => d.id === root.id || d.name.toLowerCase().startsWith(prefix));
    },
  };
}

export interface Limits {
  /** Takes one card of `kind` in `deckId` if every deck on its path has room; true if taken. */
  take(deckId: number, kind: LimitKind): boolean;
  /** The most new cards `deckId` could still get today (min over its path), ignoring siblings. */
  newBudget(deckId: number): number;
}

/**
 * BR-021: per deck, remaining = the preset's per-day limit − what was studied today. Filtered decks
 * have no limit of their own. New cards also use up the review limit unless `ignoreReviewLimit`.
 */
export function createLimits(
  tree: DeckTree,
  presets: ReadonlyMap<number, Preset>,
  today: number,
  ignoreReviewLimit: boolean,
): Limits {
  const remaining = new Map<number, Remaining>();
  const left = (deck: Deck): Remaining => {
    let r = remaining.get(deck.id);
    if (!r) {
      const preset = presetOfDeck(deck, presets);
      r = preset
        ? {
            new: Math.max(0, preset.new.perDay - studiedToday(deck.newToday, today)),
            review: Math.max(0, preset.rev.perDay - studiedToday(deck.revToday, today)),
          }
        : { new: Number.POSITIVE_INFINITY, review: Number.POSITIVE_INFINITY };
      remaining.set(deck.id, r);
    }
    return r;
  };
  const uses = (kind: LimitKind): Array<keyof Remaining> =>
    kind === 'review' ? ['review'] : ignoreReviewLimit ? ['new'] : ['new', 'review'];

  return {
    take(deckId, kind) {
      const path = tree.path(deckId).map(left);
      const keys = uses(kind);
      if (path.length === 0 || !path.every((r) => keys.every((k) => r[k] > 0))) return false;
      for (const r of path) for (const k of keys) r[k] -= 1;
      return true;
    },
    newBudget(deckId) {
      const path = tree.path(deckId).map(left);
      const keys = uses('new');
      return path.reduce((min, r) => Math.min(min, ...keys.map((k) => r[k])), Number.POSITIVE_INFINITY);
    },
  };
}
