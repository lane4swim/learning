// TC-028…TC-031: FSRS scenario tables against ts-fsrs reference values (plan IU-023).
import { describe, expect, it } from 'vitest';
import { answer } from '../../../src/domain/scheduler/answer';
import { CONFIG, ctx, NOW_S, PRESET } from '../sched/fixtures';
import { INITIAL, LAPSE, SAME_DAY, SUCCESS, type FsrsRow } from './tables';

const FSRS_CONFIG = { ...CONFIG, fsrs: true };

function check({ before, rating, preset, s, d, after }: FsrsRow): void {
  const p = preset ?? PRESET;
  const result = answer(before, rating, ctx({ preset: p, config: FSRS_CONFIG }));
  expect(result.card.fsrs?.s).toBeCloseTo(s, 6);
  expect(result.card.fsrs?.d).toBeCloseTo(d, 6);
  expect(result.card.fsrs?.dr).toBe(p.desiredRetention);
  expect(result.card.fsrs?.lrt).toBe(NOW_S);
  expect(result.card).toMatchObject(after);
  expect(result.revlog.factor).toBe(Math.round(((d - 1) / 9 + 0.1) * 1000));
}

describe('TC-028 FSRS initial state', () => {
  it.each(INITIAL)('$why', check);
});

describe('TC-029 FSRS success', () => {
  it.each(SUCCESS)('$why', check);
});

describe('TC-030 FSRS lapse', () => {
  it.each(LAPSE)('$why', check);
});

describe('TC-031 FSRS same-day', () => {
  it.each(SAME_DAY)('$why', check);
});
