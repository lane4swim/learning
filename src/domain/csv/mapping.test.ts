// Column mapping model (FR-022, WF-07 step 2) and row validation (TC-171). Plan IU-010.
import { describe, expect, it } from 'vitest';
import { defaultMapping, mapRow, mappingProblem, plainToHtml, splitTags, type ColumnMapping } from './mapping';

describe('defaultMapping', () => {
  it('preselects the special columns from the headers; the rest are fields in order', () => {
    expect(defaultMapping({ guidColumn: 0, notetypeColumn: 1, deckColumn: 2, tagsColumn: 5 }, 6)).toEqual({
      columns: 6,
      fields: [3, 4],
      tags: 5,
      guid: 0,
      notetype: 1,
      deck: 2,
    });
  });
  it('without headers every column is a field', () => {
    expect(defaultMapping({}, 3)).toEqual({
      columns: 3,
      fields: [0, 1, 2],
      tags: null,
      guid: null,
      notetype: null,
      deck: null,
    });
  });
  it('ignores header columns outside the row', () => {
    expect(defaultMapping({ tagsColumn: 9 }, 2)).toMatchObject({ fields: [0, 1], tags: null });
  });
});

describe('mappingProblem', () => {
  const base: ColumnMapping = { columns: 3, fields: [0, 1], tags: 2, guid: null, notetype: null, deck: null };
  it('accepts a valid mapping', () => {
    expect(mappingProblem(base)).toBeNull();
    expect(mappingProblem({ ...base, fields: [null, 1] })).toBeNull();
  });
  it.each([
    ['no columns', { ...base, columns: 0 }],
    ['fractional columns', { ...base, columns: 1.5 }],
    ['column out of range', { ...base, fields: [0, 3] }],
    ['negative column', { ...base, tags: -1 }],
    ['column used twice', { ...base, fields: [0, 0] }],
    ['tags column also a field', { ...base, fields: [0, 2] }],
    ['no field mapped', { ...base, fields: [null] }],
  ])('rejects %s', (_name, mapping) => {
    expect(mappingProblem(mapping)).toEqual(expect.any(String));
  });
});

describe('mapRow', () => {
  const mapping: ColumnMapping = { columns: 4, fields: [2, null, 3], tags: 1, guid: 0, notetype: null, deck: null };

  it('maps fields, tags and guid', () => {
    expect(mapRow({ line: 3, fields: ['g1', 'b  a b', 'front', 'back'] }, mapping, { html: true })).toEqual({
      ok: true,
      row: { line: 3, fields: ['front', '', 'back'], tags: ['b', 'a'], guid: 'g1', notetype: null, deck: null },
    });
  });
  it('reports a row with the wrong number of columns', () => {
    expect(mapRow({ line: 9, fields: ['a', 'b'] }, mapping, { html: true })).toEqual({
      ok: false,
      line: 9,
      reason: 'columnCount',
      expected: 4,
      actual: 2,
    });
  });
  it('escapes plain text when html is off; empty guid, note type and deck become null', () => {
    const plain: ColumnMapping = { columns: 4, fields: [0], tags: null, guid: 1, notetype: 2, deck: 3 };
    expect(mapRow({ line: 1, fields: ['a < b & c\nd', '', ' ', ''] }, plain, { html: false })).toEqual({
      ok: true,
      row: { line: 1, fields: ['a &lt; b &amp; c<br>d'], tags: [], guid: null, notetype: null, deck: null },
    });
  });
  it('trims note type and deck names', () => {
    const named: ColumnMapping = { columns: 3, fields: [0], tags: null, guid: null, notetype: 1, deck: 2 };
    expect(mapRow({ line: 1, fields: ['x', ' Basic ', ' A::B '] }, named, { html: true })).toMatchObject({
      row: { notetype: 'Basic', deck: 'A::B' },
    });
  });
});

describe('helpers', () => {
  it('plainToHtml', () => {
    expect(plainToHtml('<b>&</b>\r\nx\ry')).toBe('&lt;b&gt;&amp;&lt;/b&gt;<br>x<br>y');
  });
  it('splitTags removes duplicates (case-insensitive) and empty parts', () => {
    expect(splitTags('  a B\tb\u3000c a  ')).toEqual(['a', 'B', 'c']);
    expect(splitTags('')).toEqual([]);
  });
});
