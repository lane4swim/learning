// FSRS answers (BR-037…BR-039, D-36): steps follow BR-030 (shared with SM-2); graduation and
// review intervals come from the FSRS memory state; ease is kept for switching FSRS off.
import type { Card, RevlogEntry } from '../../model/types';
import { fuzzInterval, fuzzRandom } from '../sm2/fuzz';
import { isLeech } from '../sm2/leech';
import { currentStep, placeOnStep, stepDelay, stepIvl } from '../sm2/steps';
import type { AnswerContext, AnswerResult, Interval, Rating } from '../sm2/types';
import { dayOf } from './history';
import { createFsrsModel, type FsrsModel, type MemoryState } from './model';
import type { FsrsWarning } from './params';

export interface FsrsAnswerResult extends AnswerResult {
  warning?: FsrsWarning;
}

interface Outcome {
  card: Card;
  interval: Interval;
  ivl: number;
  leech?: boolean;
}

const days = (value: number): Interval => ({ unit: 'days', value });

/** The card's memory state before this answer and the days since its last review. */
function current(card: Card, model: FsrsModel, ctx: AnswerContext): { state: MemoryState | null; elapsed: number } {
  if (card.fsrs) {
    const elapsed = card.fsrs.lrt === undefined ? 0 : ctx.today - dayOf(card.fsrs.lrt, ctx.config);
    return { state: { stability: card.fsrs.s, difficulty: card.fsrs.d }, elapsed };
  }
  if (card.type !== 0 && card.ivl > 0) {
    // No state yet (FSRS just switched on): derive it from the SM-2 fields (BR-039).
    const elapsed = card.type === 2 ? ctx.today - (card.due - card.ivl) : 0;
    return { state: model.fromSm2(card.factor || 2500, card.ivl), elapsed };
  }
  return { state: null, elapsed: 0 };
}

function fuzzed(ivl: number, card: Card, ctx: AnswerContext, minimum = 1): number {
  const r = (ctx.fuzz ?? fuzzRandom)(card.id, card.reps);
  return fuzzInterval(ivl, r, minimum, ctx.preset.rev.maxIvl);
}

function graduate(card: Card, state: MemoryState, model: FsrsModel, ctx: AnswerContext, factor: number): Outcome {
  const ivl = fuzzed(model.interval(state.stability), card, ctx);
  return {
    card: { ...card, type: 2, queue: 2, due: ctx.today + ivl, ivl, factor, left: 0 },
    interval: days(ivl),
    ivl,
  };
}

function answerSteps(card: Card, rating: Rating, state: MemoryState, model: FsrsModel, ctx: AnswerContext): Outcome {
  const relearning = card.type === 3;
  const steps = relearning ? ctx.preset.lapse.delays : ctx.preset.new.delays;
  const next = stepDelay(steps, currentStep(card, steps), rating);
  if (next) {
    const placed = placeOnStep(steps, next.index, next.minutes, ctx);
    const interval = placed.interval;
    return {
      card: { ...card, type: relearning ? 3 : 1, queue: placed.queue, due: placed.due, left: placed.left },
      interval,
      ivl: interval.unit === 'seconds' ? -interval.value : interval.value,
    };
  }
  const factor = card.type === 0 || card.factor === 0 ? ctx.preset.new.initialFactor : card.factor;
  return graduate(card, state, model, ctx, factor);
}

function answerReview(
  card: Card,
  rating: Rating,
  before: MemoryState | null,
  elapsed: number,
  after: MemoryState,
  model: FsrsModel,
  ctx: AnswerContext,
): Outcome {
  if (rating === 1) {
    const { delays, leechFails, leechAction } = ctx.preset.lapse;
    const ivl = model.interval(after.stability);
    const lapsed: Card = { ...card, lapses: card.lapses + 1, ivl };
    const leech = isLeech(lapsed.lapses, leechFails);
    const suspend = (c: Card): Card => (leech && leechAction === 0 ? { ...c, queue: -1 } : c);
    const step = stepDelay(delays, 0, 1);
    if (!step) {
      const due = fuzzed(ivl, card, ctx);
      return {
        card: suspend({ ...lapsed, ivl: due, due: ctx.today + due, left: 0 }),
        interval: days(due),
        ivl: due,
        leech,
      };
    }
    const placed = placeOnStep(delays, step.index, step.minutes, ctx);
    return {
      card: suspend({ ...lapsed, type: 3, queue: placed.queue, due: placed.due, left: placed.left }),
      interval: placed.interval,
      ivl: placed.interval.unit === 'seconds' ? -placed.interval.value : placed.interval.value,
      leech,
    };
  }
  // Hard < Good < Easy, before and after fuzz (BR-034), each from its own next state.
  const maxIvl = ctx.preset.rev.maxIvl;
  const stateFor = (g: 2 | 3 | 4): MemoryState => (g === rating ? after : model.next(before, elapsed, g));
  const hard = model.interval(stateFor(2).stability);
  const good = Math.min(Math.max(model.interval(stateFor(3).stability), hard + 1), maxIvl);
  const easy = Math.min(Math.max(model.interval(stateFor(4).stability), good + 1), maxIvl);
  const hardF = fuzzed(hard, card, ctx);
  const goodF = fuzzed(good, card, ctx, hardF + 1);
  const easyF = fuzzed(easy, card, ctx, goodF + 1);
  const ivl = rating === 2 ? hardF : rating === 3 ? goodF : easyF;
  return { card: { ...card, due: ctx.today + ivl, ivl }, interval: days(ivl), ivl };
}

function revlogType(card: Card): RevlogEntry['type'] {
  if (card.type === 2) return 1;
  if (card.type === 3) return 2;
  return 0;
}

function lastIvl(card: Card, ctx: AnswerContext): number {
  if (card.type === 0) return 0;
  if (card.type === 2) return card.ivl;
  const steps = card.type === 3 ? ctx.preset.lapse.delays : ctx.preset.new.delays;
  return stepIvl(steps, currentStep(card, steps));
}

/** Anki writes the difficulty, normalised to 0.1–1.1, as revlog factor (AS-009). */
function revlogFactor(state: MemoryState): number {
  return Math.round(((state.difficulty - 1) / 9 + 0.1) * 1000);
}

export function answerFsrs(
  card: Card,
  rating: Rating,
  ctx: AnswerContext,
  model = createFsrsModel(ctx.preset),
): FsrsAnswerResult {
  const { state, elapsed } = current(card, model, ctx);
  const after = model.next(state, elapsed, rating);
  const outcome =
    card.type === 2
      ? answerReview(card, rating, state, elapsed, after, model, ctx)
      : answerSteps(card, rating, after, model, ctx);
  const nowSeconds = Math.floor(ctx.now / 1000);
  const next: Card = {
    ...outcome.card,
    reps: card.reps + 1,
    fsrs: { s: after.stability, d: after.difficulty, dr: model.retention, lrt: nowSeconds },
  };
  const revlog: RevlogEntry = {
    id: ctx.now,
    cid: card.id,
    ease: rating,
    ivl: outcome.ivl,
    lastIvl: lastIvl(card, ctx),
    factor: revlogFactor(after),
    time: Math.min(Math.max(0, Math.round(ctx.timeMs)), ctx.preset.maxTaken * 1000),
    type: revlogType(card),
  };
  const result: FsrsAnswerResult = { card: next, revlog, leech: outcome.leech ?? false, interval: outcome.interval };
  if (model.warning) result.warning = model.warning;
  return result;
}
