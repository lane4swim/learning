// TC-063: type-answer comparison (FR-059); plan IU-030.
import { describe, expect, it } from 'vitest';
import { compareAnswer, expectedAnswer } from './typeAnswer';

const G = (s: string) => `<span class="typeGood">${s}</span>`;
const B = (s: string) => `<span class="typeBad">${s}</span>`;
const M = (s: string) => `<span class="typeMissed">${s}</span>`;
const both = (typed: string, expected: string) =>
  `<code id="typeans">${typed}<br><span id="typearrow">&darr;</span><br>${expected}</code>`;

describe('TC-063 type-answer comparison (FR-059)', () => {
  it('a correct answer is shown once, all good', () => {
    expect(compareAnswer('Paris', 'Paris')).toBe(`<code id="typeans">${G('Paris')}</code>`);
  });

  it('compares NFC-normalised text', () => {
    expect(compareAnswer('Caf\u00e9', 'Cafe\u0301')).toBe(`<code id="typeans">${G('Caf\u00e9')}</code>`);
  });

  it('ignores leading and trailing whitespace and collapses inner runs', () => {
    expect(compareAnswer('New York', '  New   York ')).toBe(`<code id="typeans">${G('New York')}</code>`);
  });

  it('missing characters are marked on the expected line', () => {
    expect(compareAnswer('Paris', 'Pari')).toBe(both(G('Pari'), G('Pari') + M('s')));
    expect(compareAnswer('London', 'Londn')).toBe(both(G('Londn'), G('Lond') + M('o') + G('n')));
  });

  it('wrong characters are marked on the typed line', () => {
    expect(compareAnswer('Paris', 'Parix')).toBe(both(G('Pari') + B('x'), G('Pari') + M('s')));
  });

  it('is case-sensitive', () => {
    expect(compareAnswer('Paris', 'paris')).toBe(both(B('p') + G('aris'), M('P') + G('aris')));
  });

  it('nothing typed shows the expected answer as missed', () => {
    expect(compareAnswer('Paris', '')).toBe(`<code id="typeans">${M('Paris')}</code>`);
  });

  it('escapes HTML in both lines', () => {
    expect(compareAnswer('a<b', 'a<b')).toBe(`<code id="typeans">${G('a&lt;b')}</code>`);
    expect(compareAnswer('a&b', 'a')).toBe(both(G('a'), G('a') + M('&amp;b')));
  });

  it('expectedAnswer strips HTML and sound references from the field', () => {
    expect(expectedAnswer('<b>Paris</b> [sound:p.mp3]&nbsp;')).toBe('Paris');
  });
});
