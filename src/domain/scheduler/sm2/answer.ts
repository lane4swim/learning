// SM-2 answer (spec §11.2.3, BR-030…BR-036): a pure function from (card, rating, ctx) to the new
// card, its revlog entry, the leech flag and the interval the rating scheduled.
import type { Card, RevlogEntry } from '../../model/types';
import { fuzzRandom } from './fuzz';
import { isLeech } from './leech';
import { adjustFactor, lapseInterval, reviewIntervals } from './review';
import { currentStep, placeOnStep, stepDelay, stepIvl } from './steps';
import type { AnswerContext, AnswerResult, Interval, Rating } from './types';

interface Outcome {
  card: Card;
  interval: Interval;
  /** revlog.ivl: days, or −seconds for intraday steps. */
  ivl: number;
  leech?: boolean;
}

function days(value: number): Interval {
  return { unit: 'days', value };
}

function revlogIvl(interval: Interval): number {
  return interval.unit === 'seconds' ? -interval.value : interval.value;
}

function graduate(card: Card, ivl: number, factor: number, ctx: AnswerContext): Outcome {
  const capped = Math.max(1, Math.min(ivl, ctx.preset.rev.maxIvl));
  return {
    card: { ...card, type: 2, queue: 2, due: ctx.today + capped, ivl: capped, factor, left: 0 },
    interval: days(capped),
    ivl: capped,
  };
}

/** New, learning (type 1) and relearning (type 3) cards: BR-030. */
function answerSteps(card: Card, rating: Rating, ctx: AnswerContext): Outcome {
  const relearning = card.type === 3;
  const steps = relearning ? ctx.preset.lapse.delays : ctx.preset.new.delays;
  const next = stepDelay(steps, currentStep(card, steps), rating);
  if (next) {
    const placed = placeOnStep(steps, next.index, next.minutes, ctx);
    return {
      card: { ...card, type: relearning ? 3 : 1, queue: placed.queue, due: placed.due, left: placed.left },
      interval: placed.interval,
      ivl: revlogIvl(placed.interval),
    };
  }
  if (relearning) return graduate(card, rating === 4 ? card.ivl + 1 : card.ivl, card.factor, ctx);
  const [goodIvl, easyIvl] = ctx.preset.new.ints;
  return graduate(card, rating === 4 ? easyIvl : goodIvl, ctx.preset.new.initialFactor, ctx);
}

/** Review cards: BR-031 (Hard/Good/Easy), BR-033 (Again), BR-035 (leech). */
function answerReview(card: Card, rating: Rating, ctx: AnswerContext): Outcome {
  if (rating === 1) return lapse(card, ctx);
  const r = (ctx.fuzz ?? fuzzRandom)(card.id, card.reps);
  const intervals = reviewIntervals(card, ctx.preset, ctx.today, r);
  const ivl = rating === 2 ? intervals.hard : rating === 3 ? intervals.good : intervals.easy;
  const factor = rating === 2 ? adjustFactor(card.factor, -150) : rating === 4 ? card.factor + 150 : card.factor;
  return { card: { ...card, due: ctx.today + ivl, ivl, factor }, interval: days(ivl), ivl };
}

function lapse(card: Card, ctx: AnswerContext): Outcome {
  const { delays, leechFails, leechAction } = ctx.preset.lapse;
  const ivl = lapseInterval(card, ctx.preset);
  const lapsed: Card = { ...card, lapses: card.lapses + 1, factor: adjustFactor(card.factor, -200), ivl };
  const leech = isLeech(lapsed.lapses, leechFails);
  const suspend = (c: Card): Card => (leech && leechAction === 0 ? { ...c, queue: -1 } : c);
  const step = stepDelay(delays, 0, 1);
  if (!step) {
    return { card: suspend({ ...lapsed, due: ctx.today + ivl, left: 0 }), interval: days(ivl), ivl, leech };
  }
  const placed = placeOnStep(delays, step.index, step.minutes, ctx);
  return {
    card: suspend({ ...lapsed, type: 3, queue: placed.queue, due: placed.due, left: placed.left }),
    interval: placed.interval,
    ivl: revlogIvl(placed.interval),
    leech,
  };
}

/** revlog.type by the state before the answer (BR-036). */
function revlogType(card: Card): RevlogEntry['type'] {
  if (card.type === 2) return 1;
  if (card.type === 3) return 2;
  return 0;
}

/** revlog.lastIvl: 0 for a new card, the current step while (re)learning, else the interval. */
function lastIvl(card: Card, ctx: AnswerContext): number {
  if (card.type === 0) return 0;
  if (card.type === 2) return card.ivl;
  const steps = card.type === 3 ? ctx.preset.lapse.delays : ctx.preset.new.delays;
  return stepIvl(steps, currentStep(card, steps));
}

export function answerSm2(card: Card, rating: Rating, ctx: AnswerContext): AnswerResult {
  const outcome = card.type === 2 ? answerReview(card, rating, ctx) : answerSteps(card, rating, ctx);
  const after: Card = { ...outcome.card, reps: card.reps + 1 };
  const revlog: RevlogEntry = {
    id: ctx.now,
    cid: card.id,
    ease: rating,
    ivl: outcome.ivl,
    lastIvl: lastIvl(card, ctx),
    factor: after.factor,
    time: Math.min(Math.max(0, Math.round(ctx.timeMs)), ctx.preset.maxTaken * 1000),
    type: revlogType(card),
  };
  return { card: after, revlog, leech: outcome.leech ?? false, interval: outcome.interval };
}
