// D-77: which cards get the app's night colours.
import { describe, expect, it } from 'vitest';
import { needsNightDefaults, parseCssColor } from './nightDefaults';

describe('parseCssColor', () => {
  it('reads rgb() and rgba() as computed by the browser', () => {
    expect(parseCssColor('rgb(255, 255, 255)')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseCssColor('rgba(0, 0, 0, 0)')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseCssColor('rgb(30 30 30 / 0.5)')).toEqual({ r: 30, g: 30, b: 30, a: 0.5 });
    expect(parseCssColor('')).toBeNull();
    expect(parseCssColor('color(srgb 1 1 1)')).toBeNull();
  });
});

describe('needsNightDefaults', () => {
  it('the stock CSS (white background, black text) needs them', () => {
    expect(needsNightDefaults('rgb(255, 255, 255)', 'rgb(0, 0, 0)')).toBe(true);
  });
  it('dark text on a transparent background needs them', () => {
    expect(needsNightDefaults('rgba(0, 0, 0, 0)', 'rgb(0, 0, 0)')).toBe(true);
  });
  it("a deck's own dark background or light text is kept", () => {
    expect(needsNightDefaults('rgb(30, 30, 30)', 'rgb(221, 221, 221)')).toBe(false);
    expect(needsNightDefaults('rgba(0, 0, 0, 0)', 'rgb(229, 231, 235)')).toBe(false);
  });
  it('unknown colours change nothing', () => {
    expect(needsNightDefaults('', '')).toBe(false);
  });
});
