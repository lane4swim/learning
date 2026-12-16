// A small ICU MessageFormat formatter on the Intl APIs (NFR-L10N-001): plain text with '' and
// '{…}' quoting, {arg}, {arg, number}, {arg, plural, =n {…} one {…} other {…}} with #, and
// {arg, select, key {…} other {…}}. Enough for the app's own messages; no dependency needed.

export type MessageValues = Readonly<Record<string, string | number>>;

type Node =
  | { kind: 'text'; value: string }
  | { kind: 'arg'; name: string; format?: 'number' }
  | { kind: 'pound' }
  | { kind: 'plural' | 'select'; name: string; options: Record<string, Node[]> };

class Parser {
  private pos = 0;
  constructor(private readonly src: string) {}

  parse(): Node[] {
    const nodes = this.nodes(false, false);
    if (this.pos < this.src.length) throw new SyntaxError(`Unexpected "}" at ${String(this.pos)}`);
    return nodes;
  }

  private nodes(inPlural: boolean, nested: boolean): Node[] {
    const nodes: Node[] = [];
    let text = '';
    const flush = (): void => {
      if (text) nodes.push({ kind: 'text', value: text });
      text = '';
    };
    while (this.pos < this.src.length) {
      const ch = this.src.charAt(this.pos);
      if (ch === "'") {
        text += this.quoted();
      } else if (ch === '{') {
        flush();
        nodes.push(this.argument());
      } else if (ch === '}') {
        if (!nested) throw new SyntaxError(`Unexpected "}" at ${String(this.pos)}`);
        break;
      } else if (ch === '#' && inPlural) {
        flush();
        nodes.push({ kind: 'pound' });
        this.pos += 1;
      } else {
        text += ch;
        this.pos += 1;
      }
    }
    flush();
    return nodes;
  }

  /** '' is a literal apostrophe; 'x…' quotes up to the next lone apostrophe when x is a syntax char. */
  private quoted(): string {
    const next = this.src.charAt(this.pos + 1);
    if (next === "'") {
      this.pos += 2;
      return "'";
    }
    if (next !== '{' && next !== '}' && next !== '#') {
      this.pos += 1;
      return "'";
    }
    let out = '';
    this.pos += 1;
    while (this.pos < this.src.length) {
      const ch = this.src.charAt(this.pos);
      if (ch === "'") {
        if (this.src.charAt(this.pos + 1) === "'") {
          out += "'";
          this.pos += 2;
          continue;
        }
        this.pos += 1;
        return out;
      }
      out += ch;
      this.pos += 1;
    }
    return out;
  }

  private word(): string {
    this.space();
    const match = /^[^\s,{}]+/.exec(this.src.slice(this.pos));
    if (!match) throw new SyntaxError(`Expected a name at ${String(this.pos)}`);
    this.pos += match[0].length;
    this.space();
    return match[0];
  }

  private space(): void {
    while (/\s/.test(this.src.charAt(this.pos))) this.pos += 1;
  }

  private expect(ch: string): void {
    this.space();
    if (this.src.charAt(this.pos) !== ch) throw new SyntaxError(`Expected "${ch}" at ${String(this.pos)}`);
    this.pos += 1;
  }

  private argument(): Node {
    this.expect('{');
    const name = this.word();
    if (this.src.charAt(this.pos) === '}') {
      this.pos += 1;
      return { kind: 'arg', name };
    }
    this.expect(',');
    const type = this.word();
    if (type === 'number') {
      this.expect('}');
      return { kind: 'arg', name, format: 'number' };
    }
    if (type !== 'plural' && type !== 'select') throw new SyntaxError(`Unsupported type "${type}"`);
    this.expect(',');
    const options: Record<string, Node[]> = {};
    this.space();
    while (this.src.charAt(this.pos) !== '}') {
      const key = this.word();
      this.expect('{');
      options[key] = this.nodes(type === 'plural', true);
      this.expect('}');
      this.space();
      if (this.pos >= this.src.length) throw new SyntaxError('Unterminated argument');
    }
    this.pos += 1;
    if (!('other' in options)) throw new SyntaxError(`"${name}" needs an "other" option`);
    return { kind: type, name, options };
  }
}

const cache = new Map<string, Node[]>();

export function parseMessage(pattern: string): Node[] {
  let nodes = cache.get(pattern);
  if (!nodes) {
    nodes = new Parser(pattern).parse();
    cache.set(pattern, nodes);
  }
  return nodes;
}

function render(nodes: Node[], values: MessageValues, locale: string, pound?: number): string {
  const number = (n: number): string => new Intl.NumberFormat(locale).format(n);
  return nodes
    .map((node): string => {
      switch (node.kind) {
        case 'text':
          return node.value;
        case 'pound':
          return pound === undefined ? '#' : number(pound);
        case 'arg': {
          const value = values[node.name];
          if (value === undefined) return `{${node.name}}`;
          return node.format === 'number' || typeof value === 'number' ? number(Number(value)) : value;
        }
        case 'plural': {
          const n = Number(values[node.name] ?? 0);
          const exact = node.options[`=${String(n)}`];
          const category = new Intl.PluralRules(locale).select(n);
          const chosen = exact ?? node.options[category] ?? node.options.other ?? [];
          return render(chosen, values, locale, n);
        }
        case 'select': {
          const key = String(values[node.name] ?? 'other');
          return render(node.options[key] ?? node.options.other ?? [], values, locale, pound);
        }
      }
    })
    .join('');
}

export function formatMessage(pattern: string, values: MessageValues, locale: string): string {
  return render(parseMessage(pattern), values, locale);
}
