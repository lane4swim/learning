// TC-142: template errors are returned as TEMPLATE_ERROR data with a position (FR-056); plan IU-030.
import { describe, expect, it } from 'vitest';
import { context } from '../../../tests/scenarios/template/fixtures';
import { parseTemplate } from './parse';
import { renderCard } from './render';

describe('TC-142 template errors', () => {
  it('an unclosed section is an error with its position', () => {
    const result = parseTemplate('Q: {{#Front}}abc');
    expect(result).toEqual({ ok: false, error: { message: 'Unclosed section {{#Front}}', position: 3 } });
  });

  it('a closing tag without its section, and a mismatched one', () => {
    expect(parseTemplate('a{{/Front}}')).toMatchObject({ ok: false, error: { position: 1 } });
    expect(parseTemplate('{{#A}}{{/B}}')).toMatchObject({
      ok: false,
      error: { message: '{{/B}} does not close {{#A}}', position: 6 },
    });
  });

  it('renderCard returns the error with the side and template name instead of throwing', () => {
    const result = renderCard(context({ fields: { Front: 'x' }, qfmt: '{{#Front}}abc' }), 'front');
    expect(result).toEqual({
      ok: false,
      error: { message: 'Unclosed section {{#Front}}', position: 0, side: 'front', template: 'Card 1' },
    });
    const back = renderCard(context({ fields: { Front: 'x' }, qfmt: '{{Front}}', afmt: '{{^Front}}' }), 'back');
    expect(back).toMatchObject({ ok: false, error: { side: 'back' } });
  });
});
