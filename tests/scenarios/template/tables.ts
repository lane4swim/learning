// TC-060 template specification suite (FR-056) and TC-062 cloze (FR-058, BR-051); plan IU-030.
// Expected HTML is written from the FR text (D-11): fields are inserted as stored (no escaping),
// unknown fields render the marker "{unknown field NAME}", {{type:F}} renders the slot marker
// "[[type:F]]" on the front.
import type { ContextSpec } from './fixtures';

export interface TemplateRow extends ContextSpec {
  why: string;
  side?: 'front' | 'back';
  typed?: string;
  expected: string;
}

const F = { Front: 'Hello', Back: 'World', Extra: '' };

export const TEMPLATE_ROWS: TemplateRow[] = [
  { why: 'a field is replaced by its value', fields: F, qfmt: '{{Front}}', expected: 'Hello' },
  { why: 'text around tags is kept', fields: F, qfmt: 'Q: {{Front}}!', expected: 'Q: Hello!' },
  {
    why: 'field HTML is inserted as stored, not escaped',
    fields: { ...F, Front: '<b>Hi</b> &amp; <i>x</i>' },
    qfmt: '{{Front}}',
    expected: '<b>Hi</b> &amp; <i>x</i>',
  },
  { why: 'spaces inside the braces are ignored', fields: F, qfmt: '{{ Front }}', expected: 'Hello' },
  {
    why: 'field names are case-sensitive: an unknown field renders the error marker',
    fields: F,
    qfmt: '{{front}}',
    expected: '{unknown field front}',
  },
  { why: 'a section renders when its field is not empty', fields: F, qfmt: '{{#Front}}yes{{/Front}}', expected: 'yes' },
  { why: 'a section is skipped when its field is empty', fields: F, qfmt: '{{#Extra}}yes{{/Extra}}', expected: '' },
  {
    why: 'a field with only whitespace, <br> and &nbsp; counts as empty',
    fields: { ...F, Extra: ' <br> &nbsp; <div></div>' },
    qfmt: '{{#Extra}}yes{{/Extra}}',
    expected: '',
  },
  {
    why: 'a field with only an image is not empty',
    fields: { ...F, Extra: '<img src="a.png">' },
    qfmt: '{{#Extra}}yes{{/Extra}}',
    expected: 'yes',
  },
  {
    why: 'an inverted section renders when the field is empty',
    fields: F,
    qfmt: '{{^Extra}}none{{/Extra}}',
    expected: 'none',
  },
  {
    why: 'an inverted section is skipped when the field is set',
    fields: F,
    qfmt: '{{^Front}}none{{/Front}}',
    expected: '',
  },
  {
    why: 'sections nest',
    fields: F,
    qfmt: '{{#Front}}[{{#Back}}both{{/Back}}{{#Extra}}no{{/Extra}}]{{/Front}}',
    expected: '[both]',
  },
  { why: 'fields inside a section', fields: F, qfmt: '{{#Back}}A: {{Back}}{{/Back}}', expected: 'A: World' },
  { why: '{{Tags}}: the tags separated by spaces', fields: F, qfmt: '{{Tags}}', expected: 't1 t2' },
  { why: '{{Type}}: the note type name', fields: F, qfmt: '{{Type}}', expected: 'Basic' },
  { why: '{{Deck}}: the full deck name', fields: F, qfmt: '{{Deck}}', expected: 'Lang::German' },
  { why: '{{Subdeck}}: the last part of the deck name', fields: F, qfmt: '{{Subdeck}}', expected: 'German' },
  { why: '{{Card}}: the template name', fields: F, qfmt: '{{Card}}', expected: 'Card 1' },
  { why: '{{CardFlag}} without a flag is empty', fields: F, qfmt: '[{{CardFlag}}]', expected: '[]' },
  { why: '{{CardFlag}} with flag 3', fields: F, qfmt: '{{CardFlag}}', flags: 3, expected: 'flag3' },
  { why: 'sections work on special fields', fields: F, qfmt: '{{#Tags}}tagged{{/Tags}}', expected: 'tagged' },
  {
    why: 'an empty tag list is an empty field',
    fields: F,
    tags: [],
    qfmt: '{{^Tags}}untagged{{/Tags}}',
    expected: 'untagged',
  },
  {
    why: 'a field named like a special field wins over it',
    fields: { Front: 'x', Deck: 'my deck field' },
    qfmt: '{{Deck}}',
    expected: 'my deck field',
  },
  {
    why: 'back side: {{FrontSide}} is the rendered front',
    fields: F,
    qfmt: '{{Front}}',
    afmt: '{{FrontSide}}<hr id=answer>{{Back}}',
    side: 'back',
    expected: 'Hello<hr id=answer>World',
  },
  { why: '{{FrontSide}} on the front is empty', fields: F, qfmt: '[{{FrontSide}}]', expected: '[]' },
  {
    why: 'the front marks the type-answer slot',
    fields: F,
    qfmt: '{{Front}} {{type:Back}}',
    expected: 'Hello [[type:Back]]',
  },
  {
    why: 'on the back, the slot is removed from {{FrontSide}} and {{type:}} shows the comparison',
    fields: F,
    qfmt: '{{Front}} {{type:Back}}',
    afmt: '{{FrontSide}}<hr>{{type:Back}}',
    side: 'back',
    typed: 'World',
    expected: 'Hello <hr><code id="typeans"><span class="typeGood">World</span></code>',
  },
  { why: 'a lone {{ stays text', fields: F, qfmt: 'a {{ b', expected: 'a {{ b' },
  {
    why: 'template syntax inside a field value is not expanded',
    fields: { ...F, Front: '{{Back}}' },
    qfmt: '{{Front}}',
    expected: '{{Back}}',
  },
  {
    why: 'a section on an unknown field renders the error marker',
    fields: F,
    qfmt: '{{#Nope}}x{{/Nope}}',
    expected: '{unknown field Nope}',
  },
];

export interface ClozeRow {
  why: string;
  text: string;
  /** Card number N (ord = N − 1). */
  n: number;
  front: string;
  back: string;
}

const C = (inner: string) => `<span class="cloze">${inner}</span>`;
const I = (inner: string) => `<span class="cloze-inactive">${inner}</span>`;

export const CLOZE_ROWS: ClozeRow[] = [
  {
    why: 'the active cloze is hidden on the front and shown on the back',
    text: 'Paris is the capital of {{c1::France}}.',
    n: 1,
    front: `Paris is the capital of ${C('[...]')}.`,
    back: `Paris is the capital of ${C('France')}.`,
  },
  {
    why: 'a hint replaces [...] on the front',
    text: '{{c1::France::country}}',
    n: 1,
    front: C('[country]'),
    back: C('France'),
  },
  {
    why: 'other numbers are shown with class cloze-inactive',
    text: '{{c1::a}} {{c2::b}}',
    n: 1,
    front: `${C('[...]')} ${I('b')}`,
    back: `${C('a')} ${I('b')}`,
  },
  {
    why: 'card 2 of the same note',
    text: '{{c1::a}} {{c2::b}}',
    n: 2,
    front: `${I('a')} ${C('[...]')}`,
    back: `${I('a')} ${C('b')}`,
  },
  {
    why: 'all clozes with the card number are active',
    text: '{{c1::a}} and {{c1::b}}',
    n: 1,
    front: `${C('[...]')} and ${C('[...]')}`,
    back: `${C('a')} and ${C('b')}`,
  },
  {
    why: 'nested: the outer cloze hides the inner one on its own card',
    text: '{{c1::outer {{c2::inner}} end}}',
    n: 1,
    front: C('[...]'),
    back: C(`outer ${I('inner')} end`),
  },
  {
    why: 'nested: the inner cloze is active inside the inactive outer one',
    text: '{{c1::outer {{c2::inner}} end}}',
    n: 2,
    front: I(`outer ${C('[...]')} end`),
    back: I(`outer ${C('inner')} end`),
  },
  {
    why: 'one cloze can belong to several numbers',
    text: '{{c1,2::x}} {{c3::y}}',
    n: 2,
    front: `${C('[...]')} ${I('y')}`,
    back: `${C('x')} ${I('y')}`,
  },
  {
    why: 'HTML inside a cloze is kept',
    text: '{{c1::<b>bold</b>}}',
    n: 1,
    front: C('[...]'),
    back: C('<b>bold</b>'),
  },
  {
    why: 'an unterminated cloze stays text',
    text: '{{c1::abc',
    n: 1,
    front: '{{c1::abc',
    back: '{{c1::abc',
  },
];
