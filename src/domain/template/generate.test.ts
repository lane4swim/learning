// TC-050: card generation (BR-050, BR-051, AC-IU-030-5); plan IU-030.
import { describe, expect, it } from 'vitest';
import { notetype, template } from '../../../tests/scenarios/template/fixtures';
import { generateCards } from './generate';

const DECK = 5;
const basic = notetype(['Front', 'Back'], [template('Card 1', '{{Front}}')]);
const reversed = notetype(['Front', 'Back'], [template('Card 1', '{{Front}}'), template('Card 2', '{{Back}}')]);
const optional = notetype(
  ['Front', 'Back', 'Add Reverse'],
  [template('Card 1', '{{Front}}'), template('Card 2', '{{#Add Reverse}}{{Back}}{{/Add Reverse}}')],
);
const cloze = notetype(
  ['Text', 'Back Extra'],
  [template('Cloze', '{{cloze:Text}}', '{{cloze:Text}}<br>{{Back Extra}}')],
  1,
);

describe('TC-050 card generation (BR-050, BR-051)', () => {
  it('standard: a card per template whose front is not empty', () => {
    expect(generateCards(basic, ['a', ''], DECK)).toEqual({ cards: [{ ord: 0, did: DECK }] });
    expect(generateCards(basic, ['', 'b'], DECK)).toEqual({ cards: [] });
    expect(generateCards(reversed, ['a', 'b'], DECK)).toEqual({
      cards: [
        { ord: 0, did: DECK },
        { ord: 1, did: DECK },
      ],
    });
    expect(generateCards(reversed, ['a', ' <br> '], DECK)).toEqual({ cards: [{ ord: 0, did: DECK }] });
  });

  it('conditional fronts', () => {
    expect(generateCards(optional, ['a', 'b', ''], DECK).cards.map((c) => c.ord)).toEqual([0]);
    expect(generateCards(optional, ['a', 'b', 'y'], DECK).cards.map((c) => c.ord)).toEqual([0, 1]);
    expect(generateCards(optional, ['a', '', 'y'], DECK).cards.map((c) => c.ord)).toEqual([0]);
  });

  it('a front that renders the same with all fields empty makes no card', () => {
    const constant = notetype(['Front'], [template('Card 1', 'Question: {{Tags}}<br>{{Type}}')]);
    expect(generateCards(constant, ['a'], DECK)).toEqual({ cards: [] });
    // an inverted section differs between the two renderings, so the card exists
    const inverted = notetype(['Front'], [template('Card 1', 'Question {{^Front}}x{{/Front}}')]);
    expect(generateCards(inverted, ['a'], DECK)).toEqual({ cards: [{ ord: 0, did: DECK }] });
  });

  it('a template deck override wins over the target deck', () => {
    const overridden = notetype(
      ['Front', 'Back'],
      [template('Card 1', '{{Front}}'), template('Card 2', '{{Back}}', '', 77)],
    );
    expect(generateCards(overridden, ['a', 'b'], DECK).cards).toEqual([
      { ord: 0, did: DECK },
      { ord: 1, did: 77 },
    ]);
  });

  it('cloze: one card per distinct number, ord = N − 1', () => {
    expect(generateCards(cloze, ['{{c1::a}} {{c3::b}} {{c1::c}}', ''], DECK)).toEqual({
      cards: [
        { ord: 0, did: DECK },
        { ord: 2, did: DECK },
      ],
    });
    expect(generateCards(cloze, ['{{c1,2::a}}', ''], DECK).cards.map((c) => c.ord)).toEqual([0, 1]);
    expect(generateCards(cloze, ['{{c2::outer {{c4::inner}}}}', ''], DECK).cards.map((c) => c.ord)).toEqual([1, 3]);
  });

  it('cloze: only fields used with the cloze filter count', () => {
    expect(generateCards(cloze, ['no cloze', '{{c2::x}}'], DECK)).toEqual({ cards: [], error: 'no cloze found' });
    const two = notetype(['Text', 'More'], [template('Cloze', '{{cloze:Text}}{{cloze:More}}')], 1);
    expect(generateCards(two, ['plain', '{{c2::x}}'], DECK).cards.map((c) => c.ord)).toEqual([1]);
  });

  it('cloze: c0 is not a cloze number', () => {
    expect(generateCards(cloze, ['{{c0::a}}', ''], DECK)).toEqual({ cards: [], error: 'no cloze found' });
  });
});
