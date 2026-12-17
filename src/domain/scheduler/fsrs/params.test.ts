// TC-158: FSRS parameter validation (BR-040, AC-IU-023-5; plan IU-023).
import { default_w } from 'ts-fsrs';
import { describe, expect, it } from 'vitest';
import { CONFIG, ctx, NOW_S, PRESET, reviewCard } from '../../../../tests/scenarios/sched/fixtures';
import type { Preset } from '../../model/types';
import { answer } from '../answer';
import { DEFAULT_PARAMS, resolveParams } from './params';

const W21 = [...default_w].map((v, i) => (i === 3 ? v + 1 : v));
const W19 = W21.slice(0, 19);
const with_ = (keys: Partial<Preset>): Preset => ({ ...PRESET, ...keys });

describe('TC-158 FSRS parameter validation (BR-040)', () => {
  it('uses the default FSRS-6 parameters when no parameters are stored', () => {
    expect(resolveParams(PRESET)).toEqual({ w: DEFAULT_PARAMS, warning: null });
    expect(DEFAULT_PARAMS).toHaveLength(21);
    expect(resolveParams(with_({ fsrsParams6: [] })).warning).toBeNull();
  });

  it('uses 21 finite fsrsParams6', () => {
    expect(resolveParams(with_({ fsrsParams6: W21 }))).toEqual({ w: W21, warning: null });
  });

  it('accepts 19 FSRS-5 parameters from fsrsParams5 when fsrsParams6 is empty', () => {
    const { w, warning } = resolveParams(with_({ fsrsParams6: [], fsrsParams5: W19 }));
    expect(warning).toBeNull();
    expect(w.slice(0, 19)).toEqual(W19);
  });

  it.each([
    { keys: { fsrsParams6: W21.slice(0, 20) }, why: 'fsrsParams6 with 20 values' },
    { keys: { fsrsParams6: [...W21.slice(0, 20), Number.NaN] }, why: 'a NaN value' },
    { keys: { fsrsParams6: [...W21.slice(0, 20), Number.POSITIVE_INFINITY] }, why: 'an infinite value' },
    { keys: { fsrsParams6: [], fsrsParams5: W21 }, why: 'fsrsParams5 with 21 values' },
    { keys: { fsrsParams6: [], fsrsParams5: [], fsrsWeights: [1, 2, 3] }, why: 'fsrsWeights with 3 values' },
  ])('falls back to the defaults with a warning: $why', ({ keys }) => {
    const { w, warning } = resolveParams(with_(keys));
    expect(w).toEqual(DEFAULT_PARAMS);
    expect(warning?.code).toBe('fsrs-params-invalid');
  });

  it('AC-IU-023-5: answering with invalid parameters uses the defaults and returns a warning', () => {
    const before = reviewCard({ fsrs: { s: 10, d: 5, dr: 0.9, lrt: NOW_S - 10 * 86_400 } });
    const fsrsConfig = { ...CONFIG, fsrs: true };
    const invalid = answer(before, 3, ctx({ preset: with_({ fsrsParams6: [1, 2] }), config: fsrsConfig }));
    const valid = answer(before, 3, ctx({ config: fsrsConfig }));
    expect(invalid.warning?.code).toBe('fsrs-params-invalid');
    expect(valid.warning).toBeUndefined();
    expect(invalid.card.fsrs).toEqual(valid.card.fsrs);
  });

  it('a desired retention outside 0.70–0.99 falls back to 0.9 with a warning', () => {
    const before = reviewCard({ fsrs: { s: 10, d: 5, dr: 0.9, lrt: NOW_S - 10 * 86_400 } });
    const result = answer(
      before,
      3,
      ctx({ preset: with_({ desiredRetention: 1.5 }), config: { ...CONFIG, fsrs: true } }),
    );
    expect(result.warning?.code).toBe('fsrs-retention-invalid');
    expect(result.card.fsrs?.dr).toBe(0.9);
  });
});
