// Learning and relearning steps (BR-030) and the `left` encoding of Appendix F:
// left = remaining_today · 1000 + remaining_total.
import type { Card } from '../../model/types';
import type { AnswerContext, Interval, Rating } from './types';

const DAY_MINUTES = 1440;
const DAY_SECONDS = 86_400;

/** Index of the current step, read from `left`; a new card is on step 0. */
export function currentStep(card: Card, steps: readonly number[]): number {
  if (card.type === 0) return 0;
  const remaining = card.left % 1000;
  return Math.min(Math.max(steps.length - remaining, 0), Math.max(steps.length - 1, 0));
}

/** Delay in minutes for an answer that keeps the card in steps, or null when it graduates. */
export function stepDelay(
  steps: readonly number[],
  index: number,
  rating: Rating,
): { index: number; minutes: number } | null {
  const first = steps[0];
  if (first === undefined) return null;
  switch (rating) {
    case 1:
      return { index: 0, minutes: first };
    case 2: {
      if (index > 0) return { index, minutes: steps[index] ?? first };
      const second = steps[1];
      return {
        index: 0,
        minutes: second === undefined ? Math.min(first * 1.5, first + DAY_MINUTES) : (first + second) / 2,
      };
    }
    case 3: {
      const next = steps[index + 1];
      return next === undefined ? null : { index: index + 1, minutes: next };
    }
    case 4:
      return null;
  }
}

/** Start of the next scheduler day, epoch seconds (BR-010). */
function dayCutoff(ctx: AnswerContext): number {
  return ctx.config.crt + (ctx.today + 1) * DAY_SECONDS;
}

/** Steps from `index` that are due before the next day starts (at least 1), as Anki counts them. */
function remainingToday(steps: readonly number[], index: number, nowSeconds: number, cutoff: number): number {
  let time = nowSeconds;
  let ok = 0;
  for (let i = index; i < steps.length; i += 1) {
    time += (steps[i] ?? 0) * 60;
    if (time > cutoff) break;
    ok = i - index;
  }
  return ok + 1;
}

export interface StepPlacement {
  queue: 1 | 3;
  due: number;
  left: number;
  interval: Interval;
}

/** Schedules a card on step `index` with a delay in minutes. Steps of a day or more go to queue 3. */
export function placeOnStep(
  steps: readonly number[],
  index: number,
  minutes: number,
  ctx: AnswerContext,
): StepPlacement {
  const nowSeconds = Math.floor(ctx.now / 1000);
  const total = steps.length - index;
  const left = remainingToday(steps, index, nowSeconds, dayCutoff(ctx)) * 1000 + total;
  if (minutes >= DAY_MINUTES) {
    const days = Math.max(1, Math.round(minutes / DAY_MINUTES));
    return { queue: 3, due: ctx.today + days, left, interval: { unit: 'days', value: days } };
  }
  const seconds = Math.round(minutes * 60);
  return { queue: 1, due: nowSeconds + seconds, left, interval: { unit: 'seconds', value: seconds } };
}

/** The interval of the current step in revlog encoding (−seconds, or days for day steps). */
export function stepIvl(steps: readonly number[], index: number): number {
  const minutes = steps[index] ?? 0;
  return minutes >= DAY_MINUTES ? Math.max(1, Math.round(minutes / DAY_MINUTES)) : -Math.round(minutes * 60);
}
