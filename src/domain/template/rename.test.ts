// TC-221 (plan IU-043, FR-037): field references in templates follow a rename or a deletion,
// as Anki's Fields dialog does.
import { describe, expect, it } from 'vitest';
import { removeFieldRefs, renameFieldRefs } from './rename';

describe('TC-221 renameFieldRefs', () => {
  it.each([
    ['{{Front}}', '{{Word}}', 'plain reference'],
    ['{{ Front }}', '{{Word}}', 'spaces inside the braces'],
    ['{{#Front}}x{{/Front}}', '{{#Word}}x{{/Word}}', 'section'],
    ['{{^Front}}x{{/Front}}', '{{^Word}}x{{/Word}}', 'inverted section'],
    ['{{type:Front}}', '{{type:Word}}', 'filter'],
    ['{{cloze:Front}}', '{{cloze:Word}}', 'cloze filter'],
    ['{{text:hint:Front}}', '{{text:hint:Word}}', 'filter chain'],
    ['{{Frontier}} {{Front2}} {{Back}}', '{{Frontier}} {{Front2}} {{Back}}', 'other fields stay'],
    ['{{front}}', '{{front}}', 'names are case-sensitive'],
    ['Front {{Front}} {Front}', 'Front {{Word}} {Front}', 'text stays'],
    ['{{Front', '{{Front', 'an unclosed tag is text'],
  ])('%j → %j (%s)', (template, expected) => {
    expect(renameFieldRefs(template, 'Front', 'Word')).toBe(expected);
  });

  it('handles names with regular-expression characters', () => {
    expect(renameFieldRefs('{{a.b (x)}} {{aXb (x)}}', 'a.b (x)', 'c')).toBe('{{c}} {{aXb (x)}}');
    expect(renameFieldRefs('{{A}}', 'A', '$&$1')).toBe('{{$&$1}}');
  });
});

describe('TC-221 removeFieldRefs', () => {
  it.each([
    ['<b>{{Front}}</b>{{Back}}', '<b></b>{{Back}}', 'a reference is removed'],
    ['{{type:Front}}|{{ hint:Front }}', '|', 'filter forms are removed'],
    ['{{#Front}}shown {{Back}}{{/Front}}', 'shown {{Back}}', 'a section keeps its content'],
    ['{{^Front}}none{{/Front}}', 'none', 'an inverted section keeps its content'],
    ['{{Frontier}}', '{{Frontier}}', 'other fields stay'],
  ])('%j → %j (%s)', (template, expected) => {
    expect(removeFieldRefs(template, 'Front')).toBe(expected);
  });
});
