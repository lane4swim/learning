// TC-131…TC-134: scenario tables for the derived note fields (plan IU-006).
import { describe, expect, it } from 'vitest';
import { csumFromDigest, deriveNoteFields, searchText, sortField, stripHtml } from '../../../src/domain/model/derive';
import { CSUM, SEARCH_TEXT, SORT_FIELD, STRIP } from './tables';

/** The injected SHA-1 (Web Crypto, as in the worker). The expected values come from sha1sum. */
async function sha1(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)));
}

describe('TC-131 BR-053 HTML stripping', () => {
  it.each(STRIP)('$why: $html', ({ html, text }) => {
    expect(stripHtml(html)).toBe(text);
  });
});

describe('TC-132 BR-061 csum', () => {
  it.each(CSUM)('$why', async ({ field, csum }) => {
    expect(csumFromDigest(await sha1(stripHtml(field)))).toBe(csum);
    const derived = await deriveNoteFields([field, 'other'], 0, sha1);
    expect(derived.csum).toBe(csum);
  });

  it('uses only the first field, whatever the sort field', async () => {
    expect((await deriveNoteFields(['dog', 'cat'], 1, sha1)).csum).toBe(3834974802);
  });
});

describe('TC-133 BR-052 sort field', () => {
  it.each(SORT_FIELD)('$why', ({ fields, sortf, sfld }) => {
    expect(sortField(fields, sortf)).toStrictEqual(sfld);
  });
});

describe('TC-134 BR-070 searchText', () => {
  it.each(SEARCH_TEXT)('$why', ({ fields, searchText: expected }) => {
    expect(searchText(fields)).toBe(expected);
  });

  it('is part of the derived fields', async () => {
    const derived = await deriveNoteFields(['Hello <b>World</b>', '42'], 1, sha1);
    expect(derived).toEqual({ sfld: 42, csum: expect.any(Number) as number, searchText: 'hello world\u001f42' });
  });
});
