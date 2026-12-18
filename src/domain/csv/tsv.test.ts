// TSV export writer (FR-023, BR-064, spec §8.6). Plan IU-010, part of TC-174.
import { describe, expect, it } from 'vitest';
import { readHeaderBlock } from './headers';
import { parseRows } from './parse';
import { exportFileName, tsvHeader, tsvLine, tsvNoteValues, type TsvColumns } from './tsv';

const all: TsvColumns = { html: true, guid: true, notetype: true, deck: true };

describe('tsvHeader', () => {
  it('writes Anki headers with 1-based columns', () => {
    expect(tsvHeader(all, 2)).toBe(
      '#separator:tab\n#html:true\n#guid column:1\n#notetype column:2\n#deck column:3\n#tags column:6\n',
    );
  });
  it('without optional columns', () => {
    expect(tsvHeader({ html: false, guid: false, notetype: false, deck: false }, 3)).toBe(
      '#separator:tab\n#html:false\n#tags column:4\n',
    );
  });
  it('round-trips through readHeaderBlock', () => {
    expect(readHeaderBlock(tsvHeader(all, 2)).headers).toEqual({
      separator: '\t',
      html: true,
      guidColumn: 0,
      notetypeColumn: 1,
      deckColumn: 2,
      tagsColumn: 5,
    });
  });
});

describe('tsvLine', () => {
  it('quotes only fields with tabs, quotes or line breaks', () => {
    expect(tsvLine(['plain', 'a\tb', 'say "x"', 'l1\nl2', 'cr\r', ''])).toBe(
      'plain\t"a\tb"\t"say ""x"""\t"l1\nl2"\t"cr\r"\t\n',
    );
  });
  it('round-trips through the parser', () => {
    const values = ['a\tb', 'say "x"', 'l1\r\nl2', '#not a header', ' spaced '];
    expect(parseRows(tsvLine(values), '\t', { skipHashLines: true })[0]?.fields).toEqual(values);
  });
});

describe('tsvNoteValues', () => {
  const note = {
    guid: 'g1',
    notetype: 'Basic',
    deck: 'A::B',
    fields: ['<b>bold</b> &amp; <img src="cat.jpg">', 'back'],
    tags: ['t1', 't2'],
  };
  it('puts the columns in Anki order and pads fields', () => {
    expect(tsvNoteValues(note, all, 3)).toEqual([
      'g1',
      'Basic',
      'A::B',
      '<b>bold</b> &amp; <img src="cat.jpg">',
      'back',
      '',
      't1 t2',
    ]);
  });
  it('strips HTML but keeps media file names when html is off', () => {
    expect(tsvNoteValues(note, { html: false, guid: false, notetype: false, deck: false }, 2)).toEqual([
      'bold & cat.jpg',
      'back',
      't1 t2',
    ]);
  });
});

describe('exportFileName', () => {
  it('uses the local date', () => {
    expect(exportFileName(Date.UTC(2026, 11, 31, 23, 30), -60)).toBe('recall-notes-2027-01-01.txt');
    expect(exportFileName(Date.UTC(2026, 0, 5, 10), 0)).toBe('recall-notes-2026-01-05.txt');
  });
});
