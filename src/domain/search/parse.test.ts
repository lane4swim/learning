// TC-189 (plan IU-034): parser table for every FR-097 construct, precedence, quoting, escaping
// and errors with positions. Each row: input, expected AST or error, and why.
import { describe, expect, it } from 'vitest';
import type { SearchNode } from './ast';
import { parseSearch, SearchSyntaxError } from './parse';

const text = (pattern: string): SearchNode => ({ kind: 'text', pattern });
const and = (...children: SearchNode[]): SearchNode => ({ kind: 'and', children });
const or = (...children: SearchNode[]): SearchNode => ({ kind: 'or', children });
const not = (child: SearchNode): SearchNode => ({ kind: 'not', child });

const valid: Array<[query: string, ast: SearchNode, why: string]> = [
  ['', { kind: 'all' }, 'an empty query matches every card'],
  ['   ', { kind: 'all' }, 'whitespace only is empty'],
  ['dog', text('dog'), 'free text'],
  ['dog cat', and(text('dog'), text('cat')), 'juxtaposition is AND'],
  ['dog and cat', and(text('dog'), text('cat')), 'explicit and'],
  ['dog or cat', or(text('dog'), text('cat')), 'or'],
  ['dog OR cat', or(text('dog'), text('cat')), 'operators ignore case'],
  ['a b or c', or(and(text('a'), text('b')), text('c')), 'AND binds tighter than OR'],
  ['a or b c', or(text('a'), and(text('b'), text('c'))), 'AND binds tighter on the right too'],
  ['a (b or c)', and(text('a'), or(text('b'), text('c'))), 'parentheses group'],
  ['((a))', text('a'), 'nested groups collapse'],
  ['a b c', and(text('a'), text('b'), text('c')), 'AND is flattened'],
  ['a or b or c', or(text('a'), text('b'), text('c')), 'OR is flattened'],
  ['-dog', not(text('dog')), 'negation'],
  ['-(a or b)', not(or(text('a'), text('b'))), 'negated group'],
  ['--a', not(not(text('a'))), 'double negation is kept'],
  ['"a dog"', text('a dog'), 'quotes keep spaces'],
  ['"-a"', text('-a'), 'a quoted minus is text'],
  ['"or"', text('or'), 'a quoted operator is text'],
  ['a"b c"d', text('ab cd'), 'quotes inside a term'],
  ['a\\"b', text('a"b'), 'escaped quote'],
  ['a\\*b', text('a\\*b'), 'an escaped wildcard stays escaped in the pattern'],
  ['a\\_b', text('a\\_b'), 'escaped underscore stays escaped'],
  ['a\\\\b', text('a\\\\b'), 'escaped backslash stays escaped'],
  ['\\(a\\)', text('(a)'), 'escaped parentheses are literal'],
  ['\\-a', text('-a'), 'escaped minus is literal'],
  ['d*g', text('d*g'), 'wildcard *'],
  ['d_g', text('d_g'), 'wildcard _'],
  ['a\\:b', text('a:b'), 'escaped colon is not a key'],
  ['front:dog', { kind: 'field', field: 'front', pattern: 'dog' }, 'field search'],
  ['front:', { kind: 'field', field: 'front', pattern: '' }, 'empty field search'],
  ['"front:a dog"', { kind: 'field', field: 'front', pattern: 'a dog' }, 'quoted field search'],
  ['front:"a dog"', { kind: 'field', field: 'front', pattern: 'a dog' }, 'quoted value'],
  ['fr*:x', { kind: 'field', field: 'fr*', pattern: 'x' }, 'wildcard in the field name'],
  ['deck:Languages', { kind: 'deck', pattern: 'Languages' }, 'deck'],
  ['DECK:Lang*', { kind: 'deck', pattern: 'Lang*' }, 'keys ignore case; wildcard'],
  ['"deck:My Deck"', { kind: 'deck', pattern: 'My Deck' }, 'quoted deck with space'],
  ['deck:a::b', { kind: 'deck', pattern: 'a::b' }, 'subdeck path'],
  ['tag:verb', { kind: 'tag', pattern: 'verb' }, 'tag'],
  ['tag:chapter::1', { kind: 'tag', pattern: 'chapter::1' }, 'hierarchical tag'],
  ['note:Basic', { kind: 'note', pattern: 'Basic' }, 'note type'],
  ['"note:Basic (and reversed card)"', { kind: 'note', pattern: 'Basic (and reversed card)' }, 'quoted parentheses'],
  ['card:2', { kind: 'card', pattern: '2' }, 'card by number'],
  ['card:Card*', { kind: 'card', pattern: 'Card*' }, 'card by template name'],
  ['is:new', { kind: 'is', state: 'new' }, 'is:new'],
  ['is:learn', { kind: 'is', state: 'learn' }, 'is:learn'],
  ['is:review', { kind: 'is', state: 'review' }, 'is:review'],
  ['is:due', { kind: 'is', state: 'due' }, 'is:due'],
  ['is:suspended', { kind: 'is', state: 'suspended' }, 'is:suspended'],
  ['IS:Buried', { kind: 'is', state: 'buried' }, 'is values ignore case'],
  ['flag:0', { kind: 'flag', flag: 0 }, 'no flag'],
  ['flag:7', { kind: 'flag', flag: 7 }, 'purple'],
  ['prop:ivl>=10', { kind: 'prop', prop: 'ivl', op: '>=', value: 10 }, 'prop >='],
  ['prop:due<=-1', { kind: 'prop', prop: 'due', op: '<=', value: -1 }, 'negative values'],
  ['prop:reps=3', { kind: 'prop', prop: 'reps', op: '=', value: 3 }, 'prop ='],
  ['prop:lapses!=0', { kind: 'prop', prop: 'lapses', op: '!=', value: 0 }, 'prop !='],
  ['prop:ease>2.5', { kind: 'prop', prop: 'ease', op: '>', value: 2.5 }, 'decimal ease'],
  ['prop:ivl<3', { kind: 'prop', prop: 'ivl', op: '<', value: 3 }, 'prop <'],
  ['added:7', { kind: 'added', days: 7 }, 'added'],
  ['rated:1', { kind: 'rated', days: 1 }, 'rated'],
  ['nid:5', { kind: 'nid', ids: [5] }, 'one note id'],
  ['cid:1,2,3', { kind: 'cid', ids: [1, 2, 3] }, 'card id list'],
  [
    '-deck:a (tag:x or is:due) flag:1',
    and(not({ kind: 'deck', pattern: 'a' }), or({ kind: 'tag', pattern: 'x' }, { kind: 'is', state: 'due' }), {
      kind: 'flag',
      flag: 1,
    }),
    'a mixed query',
  ],
];

const invalid: Array<[query: string, code: string, position: number, why: string]> = [
  ['"abc', 'UNTERMINATED_QUOTE', 0, 'quote never closed'],
  ['a "b', 'UNTERMINATED_QUOTE', 2, 'position of the opening quote'],
  ['(a', 'UNCLOSED_PAREN', 0, 'group never closed'],
  ['a)', 'UNMATCHED_PAREN', 1, 'closing parenthesis without group'],
  ['()', 'EMPTY_GROUP', 0, 'empty group'],
  ['or a', 'MISSING_OPERAND', 0, 'or without left operand'],
  ['a or', 'MISSING_OPERAND', 2, 'or without right operand'],
  ['a or or b', 'MISSING_OPERAND', 5, 'two operators'],
  ['a and', 'MISSING_OPERAND', 2, 'and without right operand'],
  ['- a', 'EMPTY_NEGATION', 0, 'minus followed by a space'],
  ['a -', 'EMPTY_NEGATION', 2, 'trailing minus'],
  ['is:foo', 'UNKNOWN_STATE', 0, 'unknown is: value'],
  ['flag:8', 'BAD_FLAG', 0, 'flag out of range'],
  ['flag:x', 'BAD_FLAG', 0, 'flag not a number'],
  ['prop:ivl', 'BAD_PROP', 0, 'no comparison'],
  ['prop:size>1', 'BAD_PROP', 0, 'unknown property'],
  ['prop:ivl>x', 'BAD_PROP', 0, 'value not a number'],
  ['added:0', 'BAD_NUMBER', 0, 'days must be positive'],
  ['rated:x', 'BAD_NUMBER', 0, 'days must be a number'],
  ['nid:1,a', 'BAD_ID_LIST', 0, 'ids must be integers'],
  ['cid:', 'BAD_ID_LIST', 0, 'empty id list'],
  ['deck:', 'EMPTY_VALUE', 0, 'deck needs a name'],
  ['x tag:', 'EMPTY_VALUE', 2, 'tag needs a name; position of the term'],
  ['a\\', 'TRAILING_ESCAPE', 1, 'backslash at the end'],
];

describe('TC-189 search parser', () => {
  it.each(valid)('%j', (query, ast) => {
    expect(parseSearch(query)).toEqual(ast);
  });

  it.each(invalid)('%j fails with %s at %i', (query, code, position) => {
    let error: unknown;
    try {
      parseSearch(query);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(SearchSyntaxError);
    expect(error).toMatchObject({ code, position });
  });
});
