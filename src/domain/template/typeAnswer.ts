// Type-in-answer comparison (FR-059): a character diff of NFC-normalised text with collapsed
// whitespace. Typed characters are typeGood or typeBad, expected ones typeGood or typeMissed.
import { stripHtml } from '../model/derive';

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function normaliseAnswer(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim();
}

/** The expected answer of a field: HTML and [sound:] references removed. */
export function expectedAnswer(field: string): string {
  return normaliseAnswer(stripHtml(field.replace(/\[sound:[^\]]*\]/g, '')));
}

type Mark = 'typeGood' | 'typeBad' | 'typeMissed';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** User-perceived characters (grapheme clusters), so a base letter and its mark stay together. */
function graphemes(text: string): string[] {
  return Array.from(segmenter.segment(text), (s) => s.segment);
}

function spans(parts: Array<[Mark, string]>): string {
  const grouped: Array<[Mark, string]> = [];
  for (const [mark, ch] of parts) {
    const last = grouped.at(-1);
    if (last?.[0] === mark) last[1] += ch;
    else grouped.push([mark, ch]);
  }
  return grouped.map(([mark, text]) => `<span class="${mark}">${escapeHtml(text)}</span>`).join('');
}

export function compareAnswer(expectedRaw: string, typedRaw: string): string {
  const expected = normaliseAnswer(expectedRaw);
  const typed = normaliseAnswer(typedRaw);
  if (typed === '') return `<code id="typeans">${spans(graphemes(expected).map((c) => ['typeMissed', c]))}</code>`;
  if (typed === expected) return `<code id="typeans">${spans([['typeGood', expected]])}</code>`;

  const t = graphemes(typed);
  const e = graphemes(expected);
  // lcs[i][j]: longest common subsequence of t[i…] and e[j…]
  const lcs = Array.from({ length: t.length + 1 }, () => new Array<number>(e.length + 1).fill(0));
  for (let i = t.length - 1; i >= 0; i -= 1) {
    const row = lcs[i] as number[];
    const below = lcs[i + 1] as number[];
    for (let j = e.length - 1; j >= 0; j -= 1) {
      row[j] = t[i] === e[j] ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const typedLine: Array<[Mark, string]> = [];
  const expectedLine: Array<[Mark, string]> = [];
  let i = 0;
  let j = 0;
  while (i < t.length || j < e.length) {
    const tc = t[i];
    const ec = e[j];
    if (tc !== undefined && ec !== undefined && tc === ec) {
      typedLine.push(['typeGood', tc]);
      expectedLine.push(['typeGood', ec]);
      i += 1;
      j += 1;
    } else if (tc !== undefined && (ec === undefined || (lcs[i + 1]?.[j] ?? 0) >= (lcs[i]?.[j + 1] ?? 0))) {
      typedLine.push(['typeBad', tc]);
      i += 1;
    } else if (ec !== undefined) {
      expectedLine.push(['typeMissed', ec]);
      j += 1;
    }
  }
  return `<code id="typeans">${spans(typedLine)}<br><span id="typearrow">&darr;</span><br>${spans(expectedLine)}</code>`;
}
