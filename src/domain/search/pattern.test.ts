// Unit tests of FR-097 wildcard patterns (plan IU-034).
import { describe, expect, it } from 'vitest';
import { matcher, normalize } from './pattern';

describe('matcher', () => {
  it.each([
    ['dog', 'contains', 'a dog\u001fx', true],
    ['d*g', 'contains', 'dxxg', true],
    ['d*g', 'contains', 'd\u001fg', false],
    ['d_g', 'contains', 'dig', true],
    ['d_g', 'contains', 'd\u001fg', false],
    ['d\\*g', 'contains', 'd*g', true],
    ['d\\*g', 'contains', 'dog', false],
    ['a.b', 'contains', 'axb', false],
    ['a.b*', 'contains', 'a.bc', true],
    ['dog', 'whole', 'DOG', true],
    ['dog', 'whole', 'dogs', false],
    ['do*', 'whole', 'Dogs', true],
    ['d_g', 'whole', 'd\ng', true],
    ['(x)*', 'whole', '(x) y', true],
    ['\\_', 'whole', '_', true],
    ['\\\\', 'whole', '\\', true],
  ] as const)('%s %s %j → %s', (pattern, mode, text, expected) => {
    expect(matcher(pattern, mode)(text)).toBe(expected);
  });

  it('normalizes to NFC lower case', () => {
    expect(normalize('A\u0308')).toBe('ä');
    expect(matcher('A\u0308', 'contains')('ä')).toBe(true);
  });
});
