// TC-226 (plan IU-045): BR-040 option validation and the step syntax of §10.5.
import { describe, expect, it } from 'vitest';
import type { Preset } from '../model/types';
import { formatSteps, parseSteps, validatePreset } from './validateOptions';

const BASE: Preset = {
  id: 1,
  name: 'Default',
  mod: 0,
  new: { delays: [1, 10], ints: [1, 4, 0], initialFactor: 2500, perDay: 20, order: 1, bury: false },
  rev: { perDay: 200, ease4: 1.3, ivlFct: 1, maxIvl: 36500, hardFactor: 1.2, bury: false },
  lapse: { delays: [10], mult: 0, minInt: 1, leechFails: 8, leechAction: 1 },
  maxTaken: 60,
  timer: 0,
  autoplay: true,
  replayq: true,
  buryInterdayLearning: false,
  desiredRetention: 0.9,
};

type Change = (p: Preset) => Preset;

describe('TC-226 parseSteps and formatSteps', () => {
  it.each([
    ['1m 10m 1d', [1, 10, 1440], 'units m and d'],
    ['30s 1h', [0.5, 60], 'seconds and hours'],
    ['  5  15 ', [5, 15], 'no unit means minutes, extra spaces are ignored'],
    ['1.5m', [1.5], 'decimals'],
    ['365d', [525600], 'the maximum step'],
  ])('%j parses to %j (%s)', (text, minutes) => {
    expect(parseSteps(text)).toEqual({ ok: true, minutes });
  });

  it.each([
    ['', 'empty'],
    ['0m', 'notPositive'],
    ['-1m', 'invalid'],
    ['10x', 'invalid'],
    ['366d', 'tooLong'],
    [Array.from({ length: 21 }, () => '1m').join(' '), 'tooMany'],
  ])('%j is refused (%s)', (text, reason) => {
    expect(parseSteps(text)).toEqual({ ok: false, reason });
  });

  it('formats minutes with the largest whole unit', () => {
    expect(formatSteps([1, 10, 1440, 0.5, 60, 90, 1.25])).toBe('1m 10m 1d 30s 1h 90m 75s');
    expect(formatSteps([])).toBe('');
  });

  it('round-trips', () => {
    for (const text of ['1m 10m 1d', '30s', '2h 3d']) {
      const parsed = parseSteps(text);
      expect(parsed.ok && formatSteps(parsed.minutes)).toBe(text);
    }
  });
});

describe('TC-226 validatePreset (BR-040)', () => {
  it('accepts the stock preset without errors or warnings', () => {
    expect(validatePreset(BASE)).toEqual({ errors: [], warnings: [] });
  });

  const errorCases: Array<[string, Change, string]> = [
    ['no learning steps', (p) => ({ ...p, new: { ...p.new, delays: [] } }), 'new.delays'],
    [
      '21 learning steps',
      (p) => ({ ...p, new: { ...p.new, delays: Array.from({ length: 21 }, () => 1) } }),
      'new.delays',
    ],
    ['a step of 0', (p) => ({ ...p, lapse: { ...p.lapse, delays: [0] } }), 'lapse.delays'],
    ['a step over 365 days', (p) => ({ ...p, lapse: { ...p.lapse, delays: [525601] } }), 'lapse.delays'],
    ['new/day 10000', (p) => ({ ...p, new: { ...p.new, perDay: 10000 } }), 'new.perDay'],
    ['reviews/day −1', (p) => ({ ...p, rev: { ...p.rev, perDay: -1 } }), 'rev.perDay'],
    ['new/day 1.5', (p) => ({ ...p, new: { ...p.new, perDay: 1.5 } }), 'new.perDay'],
    ['retention 0.69', (p) => ({ ...p, desiredRetention: 0.69 }), 'desiredRetention'],
    ['retention 0.995', (p) => ({ ...p, desiredRetention: 0.995 }), 'desiredRetention'],
    ['maxIvl 0', (p) => ({ ...p, rev: { ...p.rev, maxIvl: 0 } }), 'rev.maxIvl'],
    ['maxIvl 36501', (p) => ({ ...p, rev: { ...p.rev, maxIvl: 36501 } }), 'rev.maxIvl'],
    ['initialFactor 1299', (p) => ({ ...p, new: { ...p.new, initialFactor: 1299 } }), 'new.initialFactor'],
    ['graduating interval 0', (p) => ({ ...p, new: { ...p.new, ints: [0, 4, 0] } }), 'new.ints.0'],
    ['easy interval NaN', (p) => ({ ...p, new: { ...p.new, ints: [1, Number.NaN, 0] } }), 'new.ints.1'],
    ['minimum interval 0', (p) => ({ ...p, lapse: { ...p.lapse, minInt: 0 } }), 'lapse.minInt'],
    ['leech threshold 0', (p) => ({ ...p, lapse: { ...p.lapse, leechFails: 0 } }), 'lapse.leechFails'],
    ['new interval 1.5', (p) => ({ ...p, lapse: { ...p.lapse, mult: 1.5 } }), 'lapse.mult'],
    ['easy bonus 0.9', (p) => ({ ...p, rev: { ...p.rev, ease4: 0.9 } }), 'rev.ease4'],
    ['interval modifier 0', (p) => ({ ...p, rev: { ...p.rev, ivlFct: 0 } }), 'rev.ivlFct'],
    ['an empty name', (p) => ({ ...p, name: '  ' }), 'name'],
  ];
  it.each(errorCases)('refuses %s (field %s)', (_label, change, field) => {
    const result = validatePreset(change(BASE));
    expect(result.errors.map((e) => e.field)).toEqual([field]);
  });

  const warningCases: Array<[string, Change, string, string]> = [
    ['hardFactor 0.8', (p) => ({ ...p, rev: { ...p.rev, hardFactor: 0.8 } }), 'rev.hardFactor', 'unusual'],
    ['hardFactor 2.1', (p) => ({ ...p, rev: { ...p.rev, hardFactor: 2.1 } }), 'rev.hardFactor', 'unusual'],
    [
      'FSRS-6 parameters of the wrong count',
      (p) => ({ ...p, fsrsParams6: [1, 2, 3] }),
      'fsrsParams6',
      'useDefaultParameters',
    ],
    [
      'FSRS-5 parameters with a non-finite value',
      (p) => ({ ...p, fsrsParams5: [...Array.from({ length: 18 }, () => 1), Number.POSITIVE_INFINITY] }),
      'fsrsParams5',
      'useDefaultParameters',
    ],
  ];
  it.each(warningCases)('warns, but does not refuse, %s', (_label, change, field, message) => {
    const result = validatePreset(change(BASE));
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([{ field, message }]);
  });

  it('accepts FSRS parameters of the exact count and empty arrays', () => {
    const p6 = Array.from({ length: 21 }, (_, i) => i / 10);
    const p5 = Array.from({ length: 19 }, (_, i) => i / 10);
    expect(validatePreset({ ...BASE, fsrsParams6: p6, fsrsParams5: p5, fsrsWeights: [] })).toEqual({
      errors: [],
      warnings: [],
    });
  });

  it('reports every invalid field at once', () => {
    const result = validatePreset({ ...BASE, desiredRetention: 2, rev: { ...BASE.rev, maxIvl: 0 } });
    expect(result.errors.map((e) => e.field).sort()).toEqual(['desiredRetention', 'rev.maxIvl']);
    expect(result.errors.every((e) => typeof e.message === 'string' && e.message !== '')).toBe(true);
  });
});
