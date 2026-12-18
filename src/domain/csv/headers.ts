// Anki's "Notes in Plain Text" # headers (FR-022, spec §8.6): lines starting with "#" at the top
// of the file. Column numbers are 1-based in the file and 0-based here.
import type { Separator } from './parse';

export interface TextHeaders {
  separator?: Separator;
  html?: boolean;
  /** `#tags:` tags added to every note. */
  tags?: string[];
  /** `#columns:` column names. */
  columns?: string[];
  /** `#notetype:` / `#deck:` fixed note type and deck names. */
  notetype?: string;
  deck?: string;
  guidColumn?: number;
  notetypeColumn?: number;
  deckColumn?: number;
  tagsColumn?: number;
}

export interface HeaderWarning {
  line: number;
  code: 'headerUnknown' | 'headerValue';
  header: string;
}

export interface HeaderBlock {
  headers: TextHeaders;
  /** Number of header lines. */
  lines: number;
  /** Length of the header block in characters (where the data starts). */
  length: number;
  warnings: HeaderWarning[];
}

const SEPARATOR_NAMES: Record<string, Separator> = {
  tab: '\t',
  '\t': '\t',
  comma: ',',
  ',': ',',
  semicolon: ';',
  ';': ';',
  pipe: '|',
  '|': '|',
};

const COLUMN_HEADERS = {
  'guid column': 'guidColumn',
  'notetype column': 'notetypeColumn',
  'deck column': 'deckColumn',
  'tags column': 'tagsColumn',
} as const;

export function splitTagText(text: string): string[] {
  return text.split(/\s+/u).filter((tag) => tag !== '');
}

/** Applies one header; false if its value is not valid; null if the header is unknown. */
function apply(headers: TextHeaders, name: string, value: string): boolean | null {
  if (name === 'separator') {
    const separator = SEPARATOR_NAMES[value.toLowerCase()] ?? SEPARATOR_NAMES[value];
    if (separator === undefined) return false;
    headers.separator = separator;
    return true;
  }
  if (name === 'html') {
    const lower = value.toLowerCase();
    if (lower !== 'true' && lower !== 'false') return false;
    headers.html = lower === 'true';
    return true;
  }
  if (Object.hasOwn(COLUMN_HEADERS, name)) {
    const column = /^\d+$/.test(value) ? Number(value) : 0;
    if (column < 1) return false;
    headers[COLUMN_HEADERS[name as keyof typeof COLUMN_HEADERS]] = column - 1;
    return true;
  }
  if (name === 'notetype' || name === 'deck') {
    if (value === '') return false;
    headers[name] = value;
    return true;
  }
  if (name === 'tags') {
    headers.tags = splitTagText(value);
    return true;
  }
  if (name === 'columns') {
    headers.columns = value.split(headers.separator ?? '\t').map((column) => column.trim());
    return true;
  }
  return null;
}

/** Reads the # lines at the start of `text` (decoded, without BOM). */
export function readHeaderBlock(text: string): HeaderBlock {
  const headers: TextHeaders = {};
  const warnings: HeaderWarning[] = [];
  let offset = 0;
  let lines = 0;
  while (offset < text.length && text[offset] === '#') {
    const end = /\r\n|\n|\r/.exec(text.slice(offset));
    const lineText = end ? text.slice(offset, offset + end.index) : text.slice(offset);
    const next = end ? offset + end.index + end[0].length : text.length;
    lines += 1;
    const colon = lineText.indexOf(':');
    const name = (colon < 0 ? lineText.slice(1) : lineText.slice(1, colon)).toLowerCase();
    const trimmedName = name.trim();
    const raw = colon < 0 ? '' : lineText.slice(colon + 1);
    // "#separator:<tab>" is a valid header, so a value of white space only is kept as written.
    const value = raw.trim() === '' ? raw : raw.trim();
    const result = colon < 0 ? null : apply(headers, trimmedName, value);
    if (result === null) warnings.push({ line: lines, code: 'headerUnknown', header: colon < 0 ? name : trimmedName });
    else if (!result) warnings.push({ line: lines, code: 'headerValue', header: trimmedName });
    offset = next;
  }
  return { headers, lines, length: offset, warnings };
}
