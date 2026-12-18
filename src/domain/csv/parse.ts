// Streaming CSV/TSV row parser (spec §8.6, FR-022): RFC 4180 quoting (doubled quotes, separators
// and line breaks inside quotes), CRLF/LF/CR line endings, empty lines skipped. Pure; text in,
// rows out, in chunks of any size.

export type Separator = ',' | '\t' | ';' | '|';
export const SEPARATORS: readonly Separator[] = ['\t', ';', ',', '|'];

export interface TextRow {
  /** 1-based line of the file where the row starts. */
  line: number;
  fields: string[];
}

export interface RowParserOptions {
  /** Line number of the first character pushed (default 1). */
  firstLine?: number;
  /** Skip lines starting with "#" before the first row (Anki # headers, read separately). */
  skipHashLines?: boolean;
}

export interface RowParser {
  /** Parses the next piece of text and returns the rows it completed. */
  push(text: string): TextRow[];
  /** Ends the text and returns the last row, if any. */
  end(): TextRow[];
}

const QUOTE = '"';

type State =
  | 'rowStart' // at the start of a line, nothing read
  | 'fieldStart' // after a separator
  | 'unquoted'
  | 'quoted'
  | 'quoteInQuoted' // a quote inside a quoted field: closing or the first of a doubled quote
  | 'afterQuoted' // text after a closing quote, kept as written (lenient)
  | 'hashLine'; // a skipped # line

export function createRowParser(separator: Separator, options: RowParserOptions = {}): RowParser {
  let line = options.firstLine ?? 1;
  let skipHash = options.skipHashLines ?? false;
  let state: State = 'rowStart';
  let field = '';
  let fields: string[] = [];
  let rowLine = line;
  /** A CR was the last character; an LF right after it belongs to the same line break. */
  let pendingCr = false;

  function finishRow(out: TextRow[]): void {
    fields.push(field);
    out.push({ line: rowLine, fields });
    fields = [];
    field = '';
    skipHash = false;
  }

  function lineBreak(out: TextRow[]): void {
    if (state === 'hashLine' || state === 'rowStart') {
      // Empty line or skipped # line: no row.
    } else {
      finishRow(out);
    }
    state = 'rowStart';
  }

  function step(ch: string, out: TextRow[]): void {
    const isBreak = ch === '\n' || ch === '\r';
    if (isBreak) {
      if (ch === '\n' && pendingCr) {
        pendingCr = false;
        if (state === 'quoted') field += ch;
        return;
      }
      pendingCr = ch === '\r';
      line += 1;
      if (state === 'quoted') {
        field += ch;
        return;
      }
      lineBreak(out);
      return;
    }
    pendingCr = false;
    switch (state) {
      case 'hashLine':
        return;
      case 'rowStart':
        rowLine = line;
        if (skipHash && ch === '#') {
          state = 'hashLine';
          return;
        }
        state = 'fieldStart';
        step(ch, out);
        return;
      case 'fieldStart':
        if (ch === QUOTE) state = 'quoted';
        else if (ch === separator) fields.push('');
        else {
          field = ch;
          state = 'unquoted';
        }
        return;
      case 'unquoted':
      case 'afterQuoted':
        if (ch === separator) {
          fields.push(field);
          field = '';
          state = 'fieldStart';
        } else field += ch;
        return;
      case 'quoted':
        if (ch === QUOTE) state = 'quoteInQuoted';
        else field += ch;
        return;
      case 'quoteInQuoted':
        if (ch === QUOTE) {
          field += QUOTE;
          state = 'quoted';
        } else if (ch === separator) {
          fields.push(field);
          field = '';
          state = 'fieldStart';
        } else {
          field += ch;
          state = 'afterQuoted';
        }
        return;
    }
  }

  return {
    push(text) {
      const out: TextRow[] = [];
      for (const ch of text) step(ch, out);
      return out;
    },
    end() {
      const out: TextRow[] = [];
      if (state !== 'rowStart' && state !== 'hashLine') finishRow(out);
      state = 'rowStart';
      return out;
    },
  };
}

/** Parses a whole text. */
export function parseRows(text: string, separator: Separator, options: RowParserOptions = {}): TextRow[] {
  const parser = createRowParser(separator, options);
  return [...parser.push(text), ...parser.end()];
}
