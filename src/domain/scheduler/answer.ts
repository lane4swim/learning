// Scheduler facade (spec §11.2.3, §11.2.4): answer() and the interval labels. Routes to FSRS
// when the collection switch `config.fsrs` is on (FR-084), else SM-2. Pure: time, the day
// number and the fuzz source come in through ctx (§7.12).
import type { Card } from '../model/types';
import { answerFsrs, type FsrsAnswerResult } from './fsrs/answer';
import { answerSm2 } from './sm2/answer';
import type { AnswerContext, Interval, Rating } from './sm2/types';

export type { AnswerContext, FuzzSource, Interval, Rating } from './sm2/types';
export type { FsrsWarning } from './fsrs/params';

/** The new card, its revlog entry, the leech flag, the interval, and FSRS option warnings. */
export type AnswerResult = FsrsAnswerResult;

export function answer(card: Card, rating: Rating, ctx: AnswerContext): AnswerResult {
  return ctx.config.fsrs ? answerFsrs(card, rating, ctx) : answerSm2(card, rating, ctx);
}

/** Intervals for [Again, Hard, Good, Easy], computed by answering with each rating (TC-154). */
export function nextIntervals(card: Card, ctx: AnswerContext): [Interval, Interval, Interval, Interval] {
  const label = (rating: Rating): Interval => answer(card, rating, ctx).interval;
  return [label(1), label(2), label(3), label(4)];
}
