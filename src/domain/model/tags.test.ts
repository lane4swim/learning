// TC-217 (plan IU-041): tag rules of FR-051 and D-52.
import { describe, expect, it } from 'vitest';
import { normaliseTags, renameTagIn, sameTag, tagMatches } from './tags';

describe('TC-217 tags', () => {
  it('splits on whitespace, drops empties and keeps the first spelling of case-insensitive duplicates', () => {
    expect(normaliseTags(['  Verb  noun', '', 'verb', 'NOUN\tA::b', '\u3000x'])).toEqual(['Verb', 'noun', 'A::b', 'x']);
    expect(normaliseTags('de  Lang::DE de')).toEqual(['de', 'Lang::DE']);
    expect(normaliseTags([])).toEqual([]);
  });

  it('compares tags case-insensitively', () => {
    expect(sameTag('Marked', 'marked')).toBe(true);
    expect(sameTag('a::b', 'a::c')).toBe(false);
  });

  it('matches hierarchically: a parent matches its children, not its prefix siblings', () => {
    expect(tagMatches('lang::de::verbs', 'Lang')).toBe(true);
    expect(tagMatches('lang::de', 'lang::de')).toBe(true);
    expect(tagMatches('language', 'lang')).toBe(false);
    expect(tagMatches('lang', 'lang::de')).toBe(false);
  });

  it('renames a tag and its children, keeps others, and merges duplicates the rename creates', () => {
    expect(renameTagIn(['lang', 'Lang::de', 'language', 'x'], 'lang', 'sprache')).toEqual([
      'sprache',
      'sprache::de',
      'language',
      'x',
    ]);
    expect(renameTagIn(['a::b', 'c'], 'A::B', 'c')).toEqual(['c']);
    expect(renameTagIn(['x'], 'y', 'z')).toEqual(['x']);
  });
});
