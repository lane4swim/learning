// Scheduler facade (spec §11.2.3): answer() and the interval labels. SM-2 today; IU-023 adds
// FSRS routing here. Pure: time, the day number and the fuzz source come in through ctx (§7.12).
import type { Card } from '../model/types';
import { answerSm2 } from './sm2/answer';
import type { AnswerContext, AnswerResult, Interval, Rating } from './sm2/types';

export type { AnswerContext, AnswerResult, FuzzSource, Interval, Rating } from './sm2/types';

export function answer(card: Card, rating: Rating, ctx: AnswerContext): AnswerResult {
  return answerSm2(card, rating, ctx);
}

/** Intervals for [Again, Hard, Good, Easy], computed by answering with each rating (TC-154). */
export function nextIntervals(card: Card, ctx: AnswerContext): [Interval, Interval, Interval, Interval] {
  const label = (rating: Rating): Interval => answer(card, rating, ctx).interval;
  return [label(1), label(2), label(3), label(4)];
}
