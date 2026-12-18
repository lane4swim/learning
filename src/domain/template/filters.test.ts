// TC-061: filters, chained right to left (FR-057); plan IU-030.
import { describe, expect, it } from 'vitest';
import { context } from '../../../tests/scenarios/template/fixtures';
import { renderCard } from './render';

function front(qfmt: string, fields: Record<string, string>, ord = 0, cloze = false): string {
  const result = renderCard(context({ fields, qfmt, ord, cloze }), 'front');
  if (!result.ok) throw new Error(result.error.message);
  return result.card.html;
}

const JP = '私 日本[にほん]語[ご]';

describe('TC-061 filters (FR-057)', () => {
  it('text: removes HTML tags and keeps entities as written', () => {
    expect(front('{{text:Front}}', { Front: '<b>Hi</b> <i>there</i> &amp;<br>x' })).toBe('Hi there &amp;x');
  });

  it('hint: a collapsed block labelled with the field name; nothing for an empty field', () => {
    expect(front('{{hint:Extra}}', { Front: 'a', Extra: 'Look up' })).toBe(
      '<details class="hint"><summary>Extra</summary>Look up</details>',
    );
    expect(front('[{{hint:Extra}}]', { Front: 'a', Extra: '' })).toBe('[]');
  });

  it('type: marks the type-answer slot on the front', () => {
    expect(front('{{type:Back}}', { Front: 'a', Back: 'b' })).toBe('[[type:Back]]');
    expect(front('{{type:cloze:Text}}', { Text: '{{c1::a}}' }, 0, true)).toBe('[[type:cloze:Text]]');
  });

  it('cloze-only: the texts of the active clozes, separated by ", "', () => {
    expect(front('{{cloze-only:Text}}', { Text: '{{c1::a}} b {{c2::c}} {{c1::d::h}}' }, 0, true)).toBe('a, d');
  });

  it('furigana: reading in brackets after the base text becomes ruby; a space before it is dropped', () => {
    expect(front('{{furigana:Front}}', { Front: JP })).toBe(
      '私<ruby><rb>日本</rb><rt>にほん</rt></ruby><ruby><rb>語</rb><rt>ご</rt></ruby>',
    );
  });

  it('kanji and kana keep the base text or the reading', () => {
    expect(front('{{kanji:Front}}', { Front: JP })).toBe('私日本語');
    expect(front('{{kana:Front}}', { Front: JP })).toBe('私にほんご');
  });

  it('[sound:…] is not a reading', () => {
    expect(front('{{furigana:Front}}', { Front: 'x[sound:a.mp3]' })).toBe('x[sound:a.mp3]');
  });

  it('chains apply right to left', () => {
    const fields = { Front: '<b>日本[にほん]</b>' };
    expect(front('{{kana:text:Front}}', fields)).toBe('にほん');
    expect(front('{{text:furigana:Front}}', fields)).toBe('日本にほん');
    expect(front('{{furigana:text:Front}}', fields)).toBe('<ruby><rb>日本</rb><rt>にほん</rt></ruby>');
  });

  it('unknown filters leave the text unchanged', () => {
    expect(front('{{nonsense:Front}}', { Front: 'Hello' })).toBe('Hello');
    expect(front('{{nonsense:text:Front}}', { Front: '<b>Hello</b>' })).toBe('Hello');
  });

  it('filters work on special fields', () => {
    expect(front('{{text:Deck}}', { Front: 'a' })).toBe('Lang::German');
  });
});
