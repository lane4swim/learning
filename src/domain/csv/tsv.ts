// TSV export (FR-023, BR-064, spec §8.6): one line per note with Anki's # headers, so Anki's
// File › Import and this app's import read it back. Columns in Anki's order: guid, note type,
// deck, fields (padded to the widest note type), tags. No scheduling information.
import { stripHtml } from '../model/derive';

export interface TsvColumns {
  /** Keep HTML (true) or strip it, keeping media file names (false). */
  html: boolean;
  guid: boolean;
  notetype: boolean;
  deck: boolean;
}

export interface TsvNote {
  guid: string;
  notetype: string;
  deck: string;
  fields: readonly string[];
  tags: readonly string[];
}

const leading = (columns: TsvColumns) => [columns.guid, columns.notetype, columns.deck].filter(Boolean).length;

/** The # header lines for notes with up to `fieldColumns` fields. */
export function tsvHeader(columns: TsvColumns, fieldColumns: number): string {
  const lines = ['#separator:tab', `#html:${String(columns.html)}`];
  let column = 1;
  if (columns.guid) lines.push(`#guid column:${String(column++)}`);
  if (columns.notetype) lines.push(`#notetype column:${String(column++)}`);
  if (columns.deck) lines.push(`#deck column:${String(column++)}`);
  lines.push(`#tags column:${String(leading(columns) + fieldColumns + 1)}`);
  return lines.join('\n') + '\n';
}

/** RFC 4180 quoting where needed: tabs, quotes, line breaks, or a leading "#" (a header to Anki). */
function quote(value: string): string {
  return /[\t"\r\n]/.test(value) || value.startsWith('#') ? `"${value.replace(/"/g, '""')}"` : value;
}

/** One TSV line, ending in a line break. */
export function tsvLine(values: readonly string[]): string {
  return values.map(quote).join('\t') + '\n';
}

/** The values of one note's line. */
export function tsvNoteValues(note: TsvNote, columns: TsvColumns, fieldColumns: number): string[] {
  const values: string[] = [];
  if (columns.guid) values.push(note.guid);
  if (columns.notetype) values.push(note.notetype);
  if (columns.deck) values.push(note.deck);
  for (let i = 0; i < fieldColumns; i += 1) {
    const field = note.fields[i] ?? '';
    values.push(columns.html ? field : stripHtml(field));
  }
  values.push(note.tags.join(' '));
  return values;
}

/** `rekal-notes-YYYY-MM-DD.txt` in local time (D-74); `timezoneOffset` in minutes west of UTC. */
export function exportFileName(nowMs: number, timezoneOffset: number): string {
  const local = new Date(nowMs - timezoneOffset * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `rekal-notes-${String(local.getUTCFullYear())}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}.txt`;
}
