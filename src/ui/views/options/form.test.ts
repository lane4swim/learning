// The SCR-008 form model (IU-045): preset ↔ form values, parse errors and BR-040 errors by field.
import { describe, expect, it } from 'vitest';
import { stockCollection } from '../../../domain/model/stock';
import type { Preset } from '../../../domain/model/types';
import { fromForm, toForm } from './form';

const stock = (): Preset => {
  const [preset] = stockCollection({ nowMs: 1e12, timezoneOffset: 0, notetypeIds: [1, 2, 3, 4, 5] }).presets;
  if (!preset) throw new Error('no stock preset');
  return preset;
};

describe('options form', () => {
  it('shows the stock preset as text and reads it back unchanged (order defaults made explicit)', () => {
    const preset = stock();
    const values = toForm(preset);
    expect(values).toMatchObject({
      name: 'Default',
      'new.perDay': '20',
      'new.delays': '1m 10m',
      'new.ints.0': '1',
      'new.initialFactor': '2.50',
      'lapse.delays': '10m',
      timer: false,
      autoplay: true,
      fsrsParams: '',
      reviewOrder: '0',
    });
    const result = fromForm(preset, values);
    expect(result.errors).toEqual([]);
    expect(result.preset).toEqual({
      ...preset,
      newGatherPriority: 0,
      newSortOrder: 1,
      newMix: 0,
      interdayLearningMix: 0,
      reviewOrder: 0,
    });
    expect(Array.isArray(result.preset.new.ints)).toBe(true);
  });

  it('writes nested values, steps, ease, booleans and selects', () => {
    const preset = stock();
    const result = fromForm(preset, {
      ...toForm(preset),
      'new.ints.1': '7',
      'new.delays': '2m 1h',
      'new.initialFactor': '2.3',
      timer: true,
      'lapse.leechAction': '0',
    });
    expect(result.errors).toEqual([]);
    expect(result.preset.new).toMatchObject({ ints: [1, 7, 0], delays: [2, 60], initialFactor: 2300 });
    expect(result.preset.timer).toBe(1);
    expect(result.preset.lapse.leechAction).toBe(0);
    expect(preset.new.ints).toEqual([1, 4, 0]);
  });

  it('reports parse errors and BR-040 errors by form field, and warnings', () => {
    const preset = stock();
    const result = fromForm(preset, {
      ...toForm(preset),
      'new.perDay': 'many',
      'lapse.delays': '0m',
      desiredRetention: '0.5',
      'rev.hardFactor': '2.5',
      fsrsParams: '1, 2, 3',
    });
    expect(result.errors).toEqual([
      { field: 'new.perDay', message: 'number' },
      { field: 'lapse.delays', message: 'notPositive' },
      { field: 'desiredRetention', message: 'range' },
    ]);
    expect(result.warnings).toEqual([
      { field: 'rev.hardFactor', message: 'unusual' },
      { field: 'fsrsParams', message: 'useDefaultParameters' },
    ]);
  });

  it('stores 19 FSRS parameters as FSRS-5 and others as FSRS-6; unchanged text keeps the stored keys', () => {
    const preset = { ...stock(), fsrsWeights: Array.from({ length: 17 }, () => 1) };
    expect(fromForm(preset, toForm(preset)).preset.fsrsWeights).toHaveLength(17);
    const five = Array.from({ length: 19 }, (_, i) => String(i / 10)).join(', ');
    expect(fromForm(preset, { ...toForm(preset), fsrsParams: five }).preset).toMatchObject({
      fsrsParams5: expect.arrayContaining([0.1]) as unknown,
      fsrsParams6: [],
      fsrsWeights: [],
    });
    expect(fromForm(preset, { ...toForm(preset), fsrsParams: '' }).preset).toMatchObject({
      fsrsParams6: [],
      fsrsParams5: [],
      fsrsWeights: [],
    });
  });
});
