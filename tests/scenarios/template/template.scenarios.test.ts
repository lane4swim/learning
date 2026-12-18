// TC-060 (FR-056) and TC-062 (FR-058, BR-051) scenario tables; plan IU-030.
import { describe, expect, it } from 'vitest';
import { renderCard } from '../../../src/domain/template/render';
import { context } from './fixtures';
import { CLOZE_ROWS, TEMPLATE_ROWS } from './tables';

function html(result: ReturnType<typeof renderCard>): string {
  if (!result.ok) throw new Error(result.error.message);
  return result.card.html;
}

describe('TC-060 template specification suite (FR-056)', () => {
  it.each(TEMPLATE_ROWS)('$why', (row) => {
    expect(html(renderCard(context(row), row.side ?? 'front', row.typed))).toBe(row.expected);
  });
});

describe('TC-062 cloze (FR-058)', () => {
  it.each(CLOZE_ROWS)('$why (card $n)', ({ text, n, front, back }) => {
    const ctx = context({
      fields: { Text: text, Extra: '' },
      qfmt: '{{cloze:Text}}',
      afmt: '{{cloze:Text}}',
      cloze: true,
      ord: n - 1,
    });
    expect(html(renderCard(ctx, 'front'))).toBe(front);
    expect(html(renderCard(ctx, 'back'))).toBe(back);
  });

  it('the stock cloze back template adds Back Extra after the cloze text', () => {
    const ctx = context({
      fields: { Text: '{{c1::a}}', 'Back Extra': 'more' },
      qfmt: '{{cloze:Text}}',
      afmt: '{{cloze:Text}}<br>{{Back Extra}}',
      cloze: true,
    });
    expect(html(renderCard(ctx, 'back'))).toBe('<span class="cloze">a</span><br>more');
  });
});
