// Memory forecast (FR-142, BR-075): the expected number of studied cards remembered today and
// after a horizon, from the FSRS-6 forgetting curve. Cards with a memory state use its stability
// and their preset's decay (w[20]); others fall back to the interval as stability and decay 0.5.
// Pure: today is passed in.
import type { Card } from '../model/types';

/** Decay used without an FSRS memory state (FSRS-4.5's fixed value). */
export const FALLBACK_DECAY = 0.5;

export interface RememberedForecast {
  studied: number;
  /** Expected remembered now. */
  today: number;
  /** Expected remembered after `days`. */
  inDays: number;
  days: number;
}

/** Not new (also when buried) and not suspended. */
export const isStudied = (card: Card): boolean => card.type !== 0 && card.queue !== -1;

/** Days since the last review: review cards from due − ivl; learning cards were just seen. */
function elapsedDays(card: Card, today: number): number {
  if (card.type !== 2 || card.queue === 1 || card.queue === 3) return 0;
  const due = card.odid !== 0 && card.odue !== 0 ? card.odue : card.due;
  return Math.max(0, today - (due - card.ivl));
}

/**
 * Retrievability `days` after today. `presetDecay` is w[20] of the card's preset; it applies only
 * with a memory state.
 */
export function retrievability(card: Card, presetDecay: number, today: number, days: number): number {
  const s = card.fsrs?.s;
  const hasState = s !== undefined && s > 0;
  const stability = hasState ? s : Math.max(card.ivl, 1);
  const decay = -(hasState ? presetDecay : FALLBACK_DECAY);
  const factor = Math.pow(0.9, 1 / decay) - 1;
  const t = elapsedDays(card, today) + days;
  return Math.pow(1 + (factor * t) / stability, decay);
}

export function expectedRemembered(
  cards: Iterable<Card>,
  decayOf: (card: Card) => number,
  today: number,
  days: number,
): RememberedForecast {
  let studied = 0;
  let now = 0;
  let later = 0;
  for (const card of cards) {
    if (!isStudied(card)) continue;
    studied += 1;
    const decay = decayOf(card);
    now += retrievability(card, decay, today, 0);
    later += retrievability(card, decay, today, days);
  }
  return { studied, today: Math.round(now), inDays: Math.round(later), days };
}
