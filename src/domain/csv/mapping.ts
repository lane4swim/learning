// Column mapping model (FR-022, WF-07 step 2): which column holds which field, the tags, the guid,
// the note type and the deck. Columns are 0-based. Rows with another number of columns than the
// mapping expects are reported, not imported (UC-003, TC-171).
import type { TextHeaders } from './headers';
import type { TextRow } from './parse';

export interface ColumnMapping {
  /** Number of columns every row must have. */
  columns: number;
  /** Column of each note field, in field order; null leaves the field empty (kept on update). */
  fields: Array<number | null>;
  tags: number | null;
  guid: number | null;
  notetype: number | null;
  deck: number | null;
}

export interface MappedRow {
  line: number;
  /** One entry per mapped field position; empty where the field is not mapped. */
  fields: string[];
  tags: string[];
  guid: string | null;
  notetype: string | null;
  deck: string | null;
}

export interface RowRejection {
  ok: false;
  line: number;
  reason: 'columnCount';
  expected: number;
  actual: number;
}

export type MapResult = { ok: true; row: MappedRow } | RowRejection;

const inRange = (column: number | undefined, columns: number) =>
  column !== undefined && Number.isInteger(column) && column >= 0 && column < columns;

/** WF-07: the # headers preselect the special columns; every other column is a field, in order. */
export function defaultMapping(headers: TextHeaders, columns: number): ColumnMapping {
  const pick = (column: number | undefined) => (inRange(column, columns) ? (column ?? null) : null);
  const mapping: ColumnMapping = {
    columns,
    fields: [],
    tags: pick(headers.tagsColumn),
    guid: pick(headers.guidColumn),
    notetype: pick(headers.notetypeColumn),
    deck: pick(headers.deckColumn),
  };
  const special = new Set([mapping.tags, mapping.guid, mapping.notetype, mapping.deck]);
  for (let column = 0; column < columns; column += 1) if (!special.has(column)) mapping.fields.push(column);
  return mapping;
}

/** Why a mapping cannot be used, or null. */
export function mappingProblem(mapping: ColumnMapping): string | null {
  if (!Number.isInteger(mapping.columns) || mapping.columns < 1) return 'columns must be a positive integer';
  const used = [mapping.tags, mapping.guid, mapping.notetype, mapping.deck, ...mapping.fields].filter(
    (column): column is number => column !== null,
  );
  if (used.some((column) => !inRange(column, mapping.columns))) return 'a column is out of range';
  if (new Set(used).size !== used.length) return 'a column is mapped twice';
  if (mapping.fields.every((column) => column === null)) return 'no field is mapped';
  return null;
}

/** HTML for plain text (`#html:false`): markup characters escaped, line breaks as <br>. */
export function plainToHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r\n|\r|\n/g, '<br>');
}

/** Tags of a tags column: split at white space, duplicates (ignoring case) dropped. */
export function splitTags(text: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const tag of text.split(/\s+/u)) {
    const key = tag.toLowerCase();
    if (tag === '' || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

function text(row: TextRow, column: number | null): string | null {
  if (column === null) return null;
  const value = (row.fields[column] ?? '').trim();
  return value === '' ? null : value;
}

export function mapRow(row: TextRow, mapping: ColumnMapping, options: { html: boolean }): MapResult {
  if (row.fields.length !== mapping.columns) {
    return { ok: false, line: row.line, reason: 'columnCount', expected: mapping.columns, actual: row.fields.length };
  }
  const value = (column: number | null) => {
    const raw = column === null ? '' : (row.fields[column] ?? '');
    return options.html ? raw : plainToHtml(raw);
  };
  return {
    ok: true,
    row: {
      line: row.line,
      fields: mapping.fields.map(value),
      tags: mapping.tags === null ? [] : splitTags(row.fields[mapping.tags] ?? ''),
      guid: text(row, mapping.guid),
      notetype: text(row, mapping.notetype),
      deck: text(row, mapping.deck),
    },
  };
}
