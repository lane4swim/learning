// TC-143: FR-053 media name normalisation and de-duplication; plan IU-037.
import { describe, expect, it } from 'vitest';
import { MAX_NAME_BYTES, isMediaName, normaliseMediaName, storedNameFor, uniqueMediaName } from './names';

const SHA = '0123456789abcdef0123456789abcdef01234567';
const OTHER = 'fedcba9876543210fedcba9876543210fedcba98';
const bytes = (s: string): number => new TextEncoder().encode(s).length;

interface Row {
  input: string;
  expected: string;
  why: string;
}

const ROWS: Row[] = [
  { input: 'photo.jpg', expected: 'photo.jpg', why: 'a plain name is unchanged' },
  { input: 'cafe\u0301.jpg', expected: 'caf\u00e9.jpg', why: 'NFC: combining accent is composed' },
  { input: 'a:b?c*.png', expected: 'abc.png', why: 'reserved characters : ? * are removed' },
  { input: 'x[1]<2>|"y"^.gif', expected: 'x12y.gif', why: 'reserved characters [ ] < > | " ^ are removed' },
  { input: 'dir/sub\\file.mp3', expected: 'dirsubfile.mp3', why: 'path separators are removed (SEC-006)' },
  {
    input: '../../etc/passwd',
    expected: '....etcpasswd',
    why: 'traversal: separators removed; names are keys, never paths',
  },
  { input: '..', expected: '', why: 'only dots: nothing left' },
  { input: 'tab\tname\u0007\u007f.png', expected: 'tabname.png', why: 'control characters are removed' },
  { input: '  spaced name.png  ', expected: 'spaced name.png', why: 'surrounding whitespace is trimmed' },
  { input: 'name. . ', expected: 'name', why: 'trailing dots and spaces are trimmed (Windows)' },
  { input: 'CON.jpg', expected: 'CON_.jpg', why: 'Windows device name gets a suffix (as in Anki)' },
  { input: 'lpt1', expected: 'lpt1_', why: 'device names are case-insensitive, also without extension' },
  { input: 'console.jpg', expected: 'console.jpg', why: 'only exact device names are changed' },
  { input: '#100% sure.png', expected: '#100% sure.png', why: '# and % are allowed; URLs encode them' },
  { input: '.hidden', expected: '.hidden', why: 'a leading dot is kept' },
  { input: `${'a'.repeat(200)}.jpg`, expected: `${'a'.repeat(116)}.jpg`, why: 'capped at 120 bytes, extension kept' },
  {
    input: `${'\u00e4'.repeat(100)}.png`,
    expected: `${'\u00e4'.repeat(58)}.png`,
    why: 'the cap counts UTF-8 bytes and never splits a character',
  },
  { input: `x.${'e'.repeat(130)}`, expected: `x.${'e'.repeat(118)}`, why: 'an overlong extension is cut as well' },
  { input: '??', expected: '', why: 'nothing left: empty (media.add answers VALIDATION)' },
];

describe('TC-143 normaliseMediaName (FR-053)', () => {
  it.each(ROWS)('$why', ({ input, expected }) => {
    const name = normaliseMediaName(input);
    expect(name).toBe(expected);
    expect(bytes(name)).toBeLessThanOrEqual(MAX_NAME_BYTES);
    expect(normaliseMediaName(name)).toBe(name); // idempotent
  });

  it('isMediaName accepts normalised names only', () => {
    expect(isMediaName('pic.png')).toBe(true);
    expect(isMediaName('a/b.png')).toBe(false);
    expect(isMediaName('http://x/y.png')).toBe(false);
    expect(isMediaName('')).toBe(false);
  });
});

describe('TC-143 uniqueMediaName', () => {
  it('appends the SHA-1 to the stem', () => {
    expect(uniqueMediaName('photo.jpg', SHA)).toBe(`photo-${SHA}.jpg`);
    expect(uniqueMediaName('noext', SHA)).toBe(`noext-${SHA}`);
  });

  it('stays within the cap by shortening the stem', () => {
    const name = uniqueMediaName(`${'b'.repeat(116)}.jpg`, SHA);
    expect(bytes(name)).toBe(MAX_NAME_BYTES);
    expect(name.endsWith(`-${SHA}.jpg`)).toBe(true);
  });
});

describe('TC-143 storedNameFor (identical content is stored once)', () => {
  it('a new name with new content is written as is', () => {
    expect(storedNameFor('a.png', SHA, { byName: undefined, sameContent: [] })).toEqual({ name: 'a.png', write: true });
  });

  it('identical content under the same name is not written again', () => {
    expect(storedNameFor('a.png', SHA, { byName: { sha1: SHA }, sameContent: ['a.png'] })).toEqual({
      name: 'a.png',
      write: false,
    });
  });

  it('identical content under another name returns the existing name', () => {
    expect(storedNameFor('b.png', SHA, { byName: undefined, sameContent: ['a.png'] })).toEqual({
      name: 'a.png',
      write: false,
    });
  });

  it('the same name with different content gets a unique name', () => {
    expect(storedNameFor('a.png', SHA, { byName: { sha1: OTHER }, sameContent: [] })).toEqual({
      name: `a-${SHA}.png`,
      write: true,
    });
  });

  it('prefers the requested name among several files with this content', () => {
    expect(storedNameFor('b.png', SHA, { byName: { sha1: SHA }, sameContent: ['a.png', 'b.png'] })).toEqual({
      name: 'b.png',
      write: false,
    });
  });
});
