// FR-097 search parser: query string → AST (BR-070 step 1). Grammar:
//   query := or ; or := and ('or' and)* ; and := unary (['and'] unary)* ;
//   unary := '-' unary | '(' or ')' | term
// Terms end at unquoted whitespace or parentheses; `"…"` may wrap a term or part of it;
// a backslash escapes the next character. `key:value` with a known key is a special search,
// any other key a field search. AND binds tighter than OR; keys and operators ignore case.
import type { CardProp, CardState, Comparison, SearchNode } from './ast';

export type SearchErrorCode =
  | 'UNTERMINATED_QUOTE'
  | 'UNCLOSED_PAREN'
  | 'UNMATCHED_PAREN'
  | 'EMPTY_GROUP'
  | 'MISSING_OPERAND'
  | 'EMPTY_NEGATION'
  | 'TRAILING_ESCAPE'
  | 'UNKNOWN_STATE'
  | 'BAD_FLAG'
  | 'BAD_PROP'
  | 'BAD_NUMBER'
  | 'BAD_ID_LIST'
  | 'EMPTY_VALUE';

/** A syntax error; `position` is the UTF-16 offset of the offending token in the query. */
export class SearchSyntaxError extends Error {
  constructor(
    readonly code: SearchErrorCode,
    readonly position: number,
  ) {
    super(`${code} at ${String(position)}`);
    this.name = 'SearchSyntaxError';
  }
}

/** One character of a term; `escaped` if it followed a backslash, `quoted` if inside quotes. */
interface Char {
  ch: string;
  escaped: boolean;
  quoted: boolean;
}

type Token =
  | { type: 'open' | 'close' | 'or' | 'and'; at: number }
  | { type: 'neg'; at: number }
  | { type: 'term'; at: number; chars: Char[] };

const STATES: readonly CardState[] = ['new', 'learn', 'review', 'due', 'suspended', 'buried'];
const PROP = /^(ivl|due|reps|lapses|ease)(<=|>=|!=|=|<|>)(-?\d+(?:\.\d+)?)$/;
const WHITESPACE = /\s/;

function tokenize(query: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < query.length) {
    const ch = query.charAt(i);
    if (WHITESPACE.test(ch)) {
      i += 1;
    } else if (ch === '(' || ch === ')') {
      tokens.push({ type: ch === '(' ? 'open' : 'close', at: i });
      i += 1;
    } else if (ch === '-') {
      const next = query.charAt(i + 1);
      if (next === '' || WHITESPACE.test(next) || next === ')') throw new SearchSyntaxError('EMPTY_NEGATION', i);
      tokens.push({ type: 'neg', at: i });
      i += 1;
    } else {
      const at = i;
      const chars: Char[] = [];
      let quoteAt = -1;
      while (i < query.length) {
        const c = query.charAt(i);
        const quoted = quoteAt >= 0;
        if (!quoted && (WHITESPACE.test(c) || c === '(' || c === ')')) break;
        if (c === '\\') {
          if (i + 1 >= query.length) throw new SearchSyntaxError('TRAILING_ESCAPE', i);
          chars.push({ ch: query.charAt(i + 1), escaped: true, quoted });
          i += 2;
        } else if (c === '"') {
          quoteAt = quoted ? -1 : i;
          i += 1;
        } else {
          chars.push({ ch: c, escaped: false, quoted });
          i += 1;
        }
      }
      if (quoteAt >= 0) throw new SearchSyntaxError('UNTERMINATED_QUOTE', quoteAt);
      const plain = chars.every((c) => !c.escaped && !c.quoted)
        ? chars
            .map((c) => c.ch)
            .join('')
            .toLowerCase()
        : '';
      if (plain === 'or' || plain === 'and') tokens.push({ type: plain, at });
      else tokens.push({ type: 'term', at, chars });
    }
  }
  return tokens;
}

/** Pattern text: wildcard escapes and backslashes stay escaped, everything else is literal. */
function pattern(chars: readonly Char[]): string {
  return chars.map((c) => (c.escaped && (c.ch === '*' || c.ch === '_' || c.ch === '\\') ? `\\${c.ch}` : c.ch)).join('');
}

const plainText = (chars: readonly Char[]): string => chars.map((c) => c.ch).join('');

function positiveInt(value: string, at: number, code: 'BAD_NUMBER' | 'BAD_FLAG'): number {
  if (!/^\d+$/.test(value)) throw new SearchSyntaxError(code, at);
  return Number(value);
}

function term(chars: readonly Char[], at: number): SearchNode {
  const colon = chars.findIndex((c) => c.ch === ':' && !c.escaped);
  if (colon <= 0) return { kind: 'text', pattern: pattern(chars) };
  const key = plainText(chars.slice(0, colon)).toLowerCase();
  const valueChars = chars.slice(colon + 1);
  const value = plainText(valueChars);
  const named = (kind: 'deck' | 'tag' | 'note' | 'card'): SearchNode => {
    if (valueChars.length === 0) throw new SearchSyntaxError('EMPTY_VALUE', at);
    return { kind, pattern: pattern(valueChars) };
  };
  switch (key) {
    case 'deck':
    case 'tag':
    case 'note':
    case 'card':
      return named(key);
    case 'is': {
      const state = value.toLowerCase() as CardState;
      if (!STATES.includes(state)) throw new SearchSyntaxError('UNKNOWN_STATE', at);
      return { kind: 'is', state };
    }
    case 'flag': {
      const flag = positiveInt(value, at, 'BAD_FLAG');
      if (flag > 7) throw new SearchSyntaxError('BAD_FLAG', at);
      return { kind: 'flag', flag };
    }
    case 'prop': {
      const match = PROP.exec(value.toLowerCase());
      if (!match) throw new SearchSyntaxError('BAD_PROP', at);
      return { kind: 'prop', prop: match[1] as CardProp, op: match[2] as Comparison, value: Number(match[3]) };
    }
    case 'added':
    case 'rated': {
      const days = positiveInt(value, at, 'BAD_NUMBER');
      if (days < 1) throw new SearchSyntaxError('BAD_NUMBER', at);
      return { kind: key, days };
    }
    case 'nid':
    case 'cid': {
      const parts = value.split(',');
      if (!parts.every((p) => /^\d+$/.test(p))) throw new SearchSyntaxError('BAD_ID_LIST', at);
      return { kind: key, ids: parts.map(Number) };
    }
    default:
      return { kind: 'field', field: pattern(chars.slice(0, colon)), pattern: pattern(valueChars) };
  }
}

function combine(kind: 'and' | 'or', parts: SearchNode[]): SearchNode {
  const children = parts.flatMap((p) => (p.kind === kind ? p.children : [p]));
  return children.length === 1 && children[0] ? children[0] : { kind, children };
}

/** Parses a search; throws SearchSyntaxError. An empty query gives `{kind: 'all'}`. */
export function parseSearch(query: string): SearchNode {
  const tokens = tokenize(query);
  let pos = 0;
  const peek = (): Token | undefined => tokens[pos];
  const endAt = query.length;

  function unary(): SearchNode {
    const token = peek();
    if (!token) throw new SearchSyntaxError('MISSING_OPERAND', endAt);
    if (token.type === 'neg') {
      pos += 1;
      return { kind: 'not', child: unary() };
    }
    if (token.type === 'open') {
      pos += 1;
      if (peek()?.type === 'close') throw new SearchSyntaxError('EMPTY_GROUP', token.at);
      const inner = or();
      if (peek()?.type !== 'close') throw new SearchSyntaxError('UNCLOSED_PAREN', token.at);
      pos += 1;
      return inner;
    }
    if (token.type === 'term') {
      pos += 1;
      return term(token.chars, token.at);
    }
    throw new SearchSyntaxError(token.type === 'close' ? 'UNMATCHED_PAREN' : 'MISSING_OPERAND', token.at);
  }

  function and(): SearchNode {
    const parts = [unary()];
    for (;;) {
      const token = peek();
      if (!token || token.type === 'or' || token.type === 'close') break;
      if (token.type === 'and') {
        pos += 1;
        const next = peek();
        if (!next || next.type === 'or' || next.type === 'and' || next.type === 'close') {
          throw new SearchSyntaxError('MISSING_OPERAND', next?.at ?? token.at);
        }
      }
      parts.push(unary());
    }
    return combine('and', parts);
  }

  function or(): SearchNode {
    const parts = [and()];
    while (peek()?.type === 'or') {
      const op = peek();
      pos += 1;
      const next = peek();
      if (!next || next.type === 'close') throw new SearchSyntaxError('MISSING_OPERAND', op?.at ?? endAt);
      if (next.type === 'or' || next.type === 'and') throw new SearchSyntaxError('MISSING_OPERAND', next.at);
      parts.push(and());
    }
    return combine('or', parts);
  }

  if (tokens.length === 0) return { kind: 'all' };
  const root = or();
  const rest = peek();
  if (rest) throw new SearchSyntaxError('UNMATCHED_PAREN', rest.at);
  return root;
}
