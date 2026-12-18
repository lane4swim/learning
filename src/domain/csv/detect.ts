// Encoding and separator detection on the first 64 kB of a text file (WF-07 step 1, §8.6).
import { parseRows, SEPARATORS, type Separator } from './parse';

/** WF-07: inspect and detection read this many bytes. */
export const DETECT_BYTES = 64 * 1024;

export interface EncodingInfo {
  /** UTF-8, or Windows-1252 for files that are not valid UTF-8 (older spreadsheet exports). */
  encoding: 'utf-8' | 'windows-1252';
  bom: boolean;
}

const hasBom = (bytes: Uint8Array) => bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;

/** Length of the UTF-8 sequence starting with `lead` and the range of its second byte; null if invalid. */
function sequence(lead: number): [length: number, low: number, high: number] | null {
  if (lead >= 0xc2 && lead <= 0xdf) return [2, 0x80, 0xbf];
  if (lead === 0xe0) return [3, 0xa0, 0xbf]; // no overlongs
  if (lead === 0xed) return [3, 0x80, 0x9f]; // no surrogates
  if (lead >= 0xe1 && lead <= 0xef) return [3, 0x80, 0xbf];
  if (lead === 0xf0) return [4, 0x90, 0xbf];
  if (lead === 0xf4) return [4, 0x80, 0x8f]; // up to U+10FFFF
  if (lead >= 0xf1 && lead <= 0xf3) return [4, 0x80, 0xbf];
  return null;
}

/** True if the bytes are UTF-8; a sequence cut off at the end of the window counts as valid. */
function isUtf8(bytes: Uint8Array): boolean {
  let i = 0;
  while (i < bytes.length) {
    const lead = bytes[i] ?? 0;
    if (lead < 0x80) {
      i += 1;
      continue;
    }
    const seq = sequence(lead);
    if (!seq) return false;
    const [length, low, high] = seq;
    for (let k = 1; k < length; k += 1) {
      if (i + k >= bytes.length) return true;
      const byte = bytes[i + k] ?? 0;
      const [min, max] = k === 1 ? [low, high] : [0x80, 0xbf];
      if (byte < min || byte > max) return false;
    }
    i += length;
  }
  return true;
}

/** WF-07: UTF-8 with or without BOM; anything else is read as Windows-1252 (with a warning). */
export function detectEncoding(bytes: Uint8Array): EncodingInfo {
  const bom = hasBom(bytes);
  return { encoding: bom || isUtf8(bytes) ? 'utf-8' : 'windows-1252', bom };
}

/** Rows used for detection. */
const SAMPLE_ROWS = 50;

/**
 * §8.6: picks the separator that splits the sample into the most consistent number of columns
 * (more than one); ties go to tab, semicolon, comma, pipe in that order. Quotes are respected,
 * leading # lines ignored, and a last line without a line break (cut off by the window) is
 * dropped. Falls back to tab.
 */
export function detectSeparator(text: string): Separator {
  const complete = /[\r\n]/.test(text) && !/[\r\n]$/.test(text) ? text.slice(0, lastBreak(text) + 1) : text;
  let best: { separator: Separator; consistent: number } | null = null;
  for (const separator of SEPARATORS) {
    const rows = parseRows(complete, separator, { skipHashLines: true }).slice(0, SAMPLE_ROWS);
    const counts = new Map<number, number>();
    for (const row of rows) counts.set(row.fields.length, (counts.get(row.fields.length) ?? 0) + 1);
    let mode = 1;
    let modeRows = 0;
    for (const [columns, n] of counts) {
      if (n > modeRows || (n === modeRows && columns > mode)) [mode, modeRows] = [columns, n];
    }
    if (mode < 2) continue;
    const consistent = modeRows / rows.length;
    if (!best || consistent > best.consistent) best = { separator, consistent };
  }
  return best?.separator ?? '\t';
}

function lastBreak(text: string): number {
  return Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r'));
}
