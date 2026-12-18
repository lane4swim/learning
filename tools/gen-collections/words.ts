// Synthetic note content (spec §14.2: only synthetic content): pseudo-words built from syllables,
// so the generated collections contain no third-party text.
import type { Random } from './prng';

const ONSETS = [
  'b',
  'd',
  'f',
  'g',
  'h',
  'k',
  'l',
  'm',
  'n',
  'p',
  'r',
  's',
  't',
  'v',
  'z',
  'br',
  'st',
  'kr',
  'pl',
  'sch',
];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'ei', 'au', 'ä', 'ö', 'ü'];
const CODAS = ['', '', 'n', 'r', 'l', 's', 't', 'ng', 'ch'];

export function word(rng: Random): string {
  const syllables = rng.int(1, 3);
  let out = '';
  for (let i = 0; i < syllables; i += 1) out += rng.pick(ONSETS) + rng.pick(VOWELS) + rng.pick(CODAS);
  return out;
}

export function phrase(rng: Random, min: number, max: number): string {
  const n = rng.int(min, max);
  const words: string[] = [];
  for (let i = 0; i < n; i += 1) words.push(word(rng));
  return words.join(' ');
}

/** Field HTML as decks have it: plain text, bold, line breaks, the odd list or entity. */
export function html(rng: Random): string {
  const text = phrase(rng, 1, 6);
  switch (rng.weighted([6, 1, 1, 1, 1])) {
    case 1:
      return `<b>${text}</b>`;
    case 2:
      return `${text}<br>${phrase(rng, 1, 4)}`;
    case 3:
      return `<ul><li>${text}</li><li>${phrase(rng, 1, 3)}</li></ul>`;
    case 4:
      return `${text} &amp; ${word(rng)}`;
    default:
      return text;
  }
}

/** A cloze text with `count` deletions c1…cN. */
export function cloze(rng: Random, count: number): string {
  const parts: string[] = [];
  for (let c = 1; c <= count; c += 1) parts.push(`${phrase(rng, 1, 3)} {{c${String(c)}::${word(rng)}}}`);
  return `${parts.join(' ')} ${phrase(rng, 0, 2)}`.trim();
}

const GUID_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&()*+,-./:;<=>?@[]^_`{|}~';

/**
 * A 10-character guid in Anki's alphabet (base91), unique per `index` < 91³: the first three
 * characters encode the index, the other seven are random. Per-note generators are seeded with a
 * 32-bit hash, so random guids alone would collide in DS-06 (birthday bound at 100k notes).
 */
export function guid(rng: Random, index: number): string {
  if (!Number.isInteger(index) || index < 0 || index >= 91 ** 3) throw new RangeError('guid index out of range');
  const base = GUID_CHARS.length;
  let out = '';
  for (let rest = index, i = 0; i < 3; i += 1, rest = Math.floor(rest / base)) out += GUID_CHARS.charAt(rest % base);
  for (let i = 0; i < 7; i += 1) out += GUID_CHARS.charAt(rng.int(0, base - 1));
  return out;
}
