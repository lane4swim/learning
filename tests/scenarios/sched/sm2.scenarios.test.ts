// TC-020…TC-024: SM-2 scenario tables (plan IU-021; spec BR-030…BR-033).
import { describe, expect, it } from 'vitest';
import { answer } from '../../../src/domain/scheduler/answer';
import { ctx, PRESET } from './fixtures';
import { GRADUATION, LAPSE, LEARNING, RELEARNING, REVIEW, type AnswerRow } from './tables';

function check({ before, rating, preset, after, revlog }: AnswerRow): void {
  const result = answer(before, rating, ctx({ preset: preset ?? PRESET }));
  expect(result.card).toEqual({ ...before, ...after });
  expect(result.revlog).toMatchObject({ ...revlog, cid: before.id, ease: rating });
}

describe('TC-020 learning steps', () => {
  it.each(LEARNING)('$why', check);
});

describe('TC-021 graduation', () => {
  it.each(GRADUATION)('$why', check);
});

describe('TC-022 review Hard/Good/Easy', () => {
  it.each(REVIEW)('$why', check);
});

describe('TC-023 lapse', () => {
  it.each(LAPSE)('$why', check);
});

describe('TC-024 relearning', () => {
  it.each(RELEARNING)('$why', check);
});
