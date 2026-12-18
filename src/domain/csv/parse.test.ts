// TC-169: separator and encoding detection (comma/tab/semicolon/pipe, UTF-8 with and without BOM)
// and RFC 4180 quoting incl. embedded newlines (spec §8.6, WF-07 step 1). Plan IU-010.
import { describe, expect, it } from 'vitest';
import { detectEncoding, detectSeparator } from './detect';
import { createRowParser, parseRows, type Separator } from './parse';

const utf8 = (text: string) => new TextEncoder().encode(text);
const BOM = [0xef, 0xbb, 0xbf];

describe('TC-169 separator detection', () => {
  const cases: Array<[name: string, text: string, expected: Separator, why: string]> = [
    ['tab', 'a\tb\nc\td\n', '\t', 'plain TSV'],
    ['comma', 'a,b\nc,d\n', ',', 'plain CSV'],
    ['semicolon', 'a;b;c\nd;e;f\n', ';', 'European spreadsheet CSV'],
    ['pipe', 'a|b\nc|d\n', '|', 'pipe-separated'],
    ['tab wins over commas in prose', 'one, two\tthree\nfour five\tsix, seven\n', '\t', 'only tab is consistent'],
    ['quoted separators are ignored', '"x;y",b\n"z;w",c\n', ',', 'semicolons only inside quotes'],
    ['consistency beats frequency', 'a,b,c;d\ne;f\ng;h\n', ';', 'comma count varies, semicolon does not'],
    ['one column falls back to tab', 'alpha\nbeta\n', '\t', 'nothing to split on'],
    ['empty text falls back to tab', '', '\t', 'nothing to split on'],
  ];
  it.each(cases)('%s', (_name, text, expected) => {
    expect(detectSeparator(text)).toBe(expected);
  });

  it('ignores leading # header lines and a last line cut off by the 64 kB window', () => {
    expect(detectSeparator('#html:true\n#notetype column:1\na;b\nc;d\ne;f;g;h;')).toBe(';');
  });
});

describe('TC-169 encoding detection', () => {
  it('UTF-8 without BOM', () => {
    expect(detectEncoding(utf8('Grüße, 日本\n'))).toEqual({ encoding: 'utf-8', bom: false });
  });
  it('UTF-8 with BOM', () => {
    expect(detectEncoding(new Uint8Array([...BOM, ...utf8('a,b')]))).toEqual({ encoding: 'utf-8', bom: true });
  });
  it('accepts a multi-byte character cut off at the end of the window', () => {
    const bytes = utf8('abc€');
    expect(detectEncoding(bytes.slice(0, bytes.length - 1))).toEqual({ encoding: 'utf-8', bom: false });
  });
  it('falls back to Windows-1252 for bytes that are not UTF-8', () => {
    expect(detectEncoding(new Uint8Array([0x47, 0x72, 0xfc, 0xdf, 0x65]))).toEqual({
      encoding: 'windows-1252',
      bom: false,
    });
  });
  it.each([
    ['overlong', [0xc0, 0xaf]],
    ['surrogate', [0xed, 0xa0, 0x80]],
    ['above U+10FFFF', [0xf4, 0x90, 0x80, 0x80]],
    ['stray continuation byte', [0x80, 0x41]],
    ['truncated sequence followed by ASCII', [0xe2, 0x82, 0x41]],
  ])('rejects invalid UTF-8: %s', (_name, bytes) => {
    expect(detectEncoding(new Uint8Array(bytes)).encoding).toBe('windows-1252');
  });
  it('accepts 2-, 3- and 4-byte sequences', () => {
    expect(detectEncoding(utf8('é € 😀')).encoding).toBe('utf-8');
  });
});

describe('TC-169 RFC 4180 parsing', () => {
  const rows = (text: string, sep: Separator = ',') => parseRows(text, sep).map((row) => row.fields);

  it('splits plain fields, keeps empty and trailing fields', () => {
    expect(rows('a,,b\nc,d,\n')).toEqual([
      ['a', '', 'b'],
      ['c', 'd', ''],
    ]);
  });
  it('reads quoted fields with separators, doubled quotes and embedded newlines', () => {
    expect(rows('"x, y","say ""hi""","line 1\nline 2\r\nline 3"\nlast,"q"')).toEqual([
      ['x, y', 'say "hi"', 'line 1\nline 2\r\nline 3'],
      ['last', 'q'],
    ]);
  });
  it('accepts CRLF, LF and CR line endings and skips empty lines', () => {
    expect(rows('a,b\r\n\r\nc,d\re,f\n\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['e', 'f'],
    ]);
  });
  it('keeps quotes inside unquoted fields and text after a closing quote', () => {
    expect(rows('5" screen,"a"b\n')).toEqual([['5" screen', 'ab']]);
  });
  it('reads an unterminated quoted field up to the end of the text', () => {
    expect(rows('a,"open\nstill open')).toEqual([['a', 'open\nstill open']]);
  });
  it('uses the given separator only', () => {
    expect(rows('a,b\tc|d', '\t')).toEqual([['a,b', 'c|d']]);
    expect(rows('a,b|c;d', '|')).toEqual([['a,b', 'c;d']]);
    expect(rows('a,b;"c;d"', ';')).toEqual([['a,b', 'c;d']]);
  });
  it('numbers rows by the line they start on', () => {
    const parsed = parseRows('a,"1\n2"\n\nb,c\nd,e', ',');
    expect(parsed.map((row) => row.line)).toEqual([1, 4, 5]);
  });
  it('skips leading # lines when asked and counts them in line numbers', () => {
    const parsed = parseRows('#separator:comma\n#html:true\na,b\n#not a header,c\n', ',', { skipHashLines: true });
    expect(parsed).toEqual([
      { line: 3, fields: ['a', 'b'] },
      { line: 4, fields: ['#not a header', 'c'] },
    ]);
  });
  it('starts counting at firstLine', () => {
    expect(parseRows('a\nb', ',', { firstLine: 7 }).map((row) => row.line)).toEqual([7, 8]);
  });

  it('gives the same rows however the text is split into chunks', () => {
    const text = '#h:1\r\n"a ""b""",c\r\n"multi\r\nline",d\r\ne,"f"\r\n\r\ng,h';
    const whole = parseRows(text, ',', { skipHashLines: true });
    for (const size of [1, 2, 3, 5, 7]) {
      const parser = createRowParser(',', { skipHashLines: true });
      const out = [];
      for (let i = 0; i < text.length; i += size) out.push(...parser.push(text.slice(i, i + size)));
      out.push(...parser.end());
      expect(out, `chunk size ${String(size)}`).toEqual(whole);
    }
    expect(whole.map((row) => row.fields)).toEqual([
      ['a "b"', 'c'],
      ['multi\r\nline', 'd'],
      ['e', 'f'],
      ['g', 'h'],
    ]);
  });
});
