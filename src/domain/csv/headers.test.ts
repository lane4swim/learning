// Anki "Notes in Plain Text" # headers (FR-022, spec §8.6). Plan IU-010, part of TC-047/TC-169.
import { describe, expect, it } from 'vitest';
import { readHeaderBlock } from './headers';

describe('readHeaderBlock', () => {
  it('reads all headers of an Anki export; column numbers become 0-based', () => {
    const text = [
      '#separator:tab',
      '#html:true',
      '#guid column:1',
      '#notetype column:2',
      '#deck column:3',
      '#tags column:6',
      'g1\tBasic\tDefault\tfront\tback\ttag',
    ].join('\n');
    const block = readHeaderBlock(text);
    expect(block.headers).toEqual({
      separator: '\t',
      html: true,
      guidColumn: 0,
      notetypeColumn: 1,
      deckColumn: 2,
      tagsColumn: 5,
    });
    expect(block.lines).toBe(6);
    expect(text.slice(block.length)).toBe('g1\tBasic\tDefault\tfront\tback\ttag');
    expect(block.warnings).toEqual([]);
  });

  it.each([
    ['tab', '\t'],
    ['Tab', '\t'],
    ['\t', '\t'],
    ['comma', ','],
    ['Comma', ','],
    [',', ','],
    ['semicolon', ';'],
    [';', ';'],
    ['pipe', '|'],
    ['Pipe', '|'],
    ['|', '|'],
  ])('separator %j', (value, expected) => {
    expect(readHeaderBlock(`#separator:${value}\n`).headers.separator).toBe(expected);
  });

  it('reads the fixed note type, deck, tags and column names; CRLF and BOM-free text', () => {
    const block = readHeaderBlock('#notetype:Basic\r\n#deck:Lang::German\r\n#tags:a  b\r\n#columns:Front\tBack\r\nx');
    expect(block.headers).toEqual({
      notetype: 'Basic',
      deck: 'Lang::German',
      tags: ['a', 'b'],
      columns: ['Front', 'Back'],
    });
    expect(block.lines).toBe(4);
  });

  it('splits #columns by the separator header when it came first', () => {
    expect(readHeaderBlock('#separator:comma\n#columns:Front,Back\n').headers.columns).toEqual(['Front', 'Back']);
  });

  it('html:false, header names in any case, values trimmed', () => {
    expect(readHeaderBlock('#HTML: false \n#Tags Column: 3\n').headers).toEqual({ html: false, tagsColumn: 2 });
  });

  it('warns about unknown headers, bad values and comments, and keeps going', () => {
    const block = readHeaderBlock('#separator:space\n#html:maybe\n#deck column:0\n#match scope:notetype\n# comment\na');
    expect(block.headers).toEqual({});
    expect(block.warnings).toEqual([
      { line: 1, code: 'headerValue', header: 'separator' },
      { line: 2, code: 'headerValue', header: 'html' },
      { line: 3, code: 'headerValue', header: 'deck column' },
      { line: 4, code: 'headerUnknown', header: 'match scope' },
      { line: 5, code: 'headerUnknown', header: ' comment' },
    ]);
    expect(block.lines).toBe(5);
  });

  it('a file without headers has an empty block', () => {
    expect(readHeaderBlock('a,b\n#c,d\n')).toEqual({ headers: {}, lines: 0, length: 0, warnings: [] });
  });

  it('a header block that fills the whole text', () => {
    expect(readHeaderBlock('#html:true')).toMatchObject({ headers: { html: true }, lines: 1, length: 10 });
  });
});
