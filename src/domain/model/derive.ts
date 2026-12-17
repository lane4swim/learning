// Derived note fields (spec BR-052, BR-053, BR-061, BR-070 step 3) and note guids (BR-060).
// Pure: hashing and randomness are passed in (§7.12). DOMParser does not exist in workers, so
// stripping and entity decoding are plain string code.

/** Elements whose start and end tags separate words (prompt IU-006). */
const BLOCK_TAGS = new Set([
  'br',
  'div',
  'p',
  'li',
  'tr',
  'td',
  'th',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'pre',
  'hr',
]);

/** Named entities decoded by stripHtml; others stay as written. */
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  shy: '\u00ad',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  middot: '·',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  laquo: '«',
  raquo: '»',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  sect: '§',
  para: '¶',
  times: '×',
  divide: '÷',
  plusmn: '±',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  sup2: '²',
  sup3: '³',
  micro: 'µ',
  iexcl: '¡',
  iquest: '¿',
  szlig: 'ß',
};
// Latin-1 letters with accents: &Auml; &auml; &eacute; … (generated, so the table stays short).
const ACCENTED: Array<[string, string]> = [
  ['uml', 'AEIOUaeiouy'],
  ['acute', 'AEIOUYaeiouy'],
  ['grave', 'AEIOUaeiou'],
  ['circ', 'AEIOUaeiou'],
  ['tilde', 'ANOano'],
  ['ring', 'Aa'],
  ['cedil', 'Cc'],
];
const DIACRITIC: Record<string, string> = {
  uml: '\u0308',
  acute: '\u0301',
  grave: '\u0300',
  circ: '\u0302',
  tilde: '\u0303',
  ring: '\u030a',
  cedil: '\u0327',
};
for (const [kind, letters] of ACCENTED) {
  for (const letter of letters) NAMED_ENTITIES[letter + kind] = (letter + (DIACRITIC[kind] ?? '')).normalize('NFC');
}
Object.assign(NAMED_ENTITIES, {
  AElig: 'Æ',
  aelig: 'æ',
  Oslash: 'Ø',
  oslash: 'ø',
  ETH: 'Ð',
  eth: 'ð',
  THORN: 'Þ',
  thorn: 'þ',
});

const ENTITY = /&(#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g;

/** Decodes numeric and known named entities once; unknown or invalid ones stay as written. */
export function decodeEntities(text: string): string {
  return text.replace(ENTITY, (whole, body: string) => {
    if (body.startsWith('#')) {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return valid ? String.fromCodePoint(code) : whole;
    }
    return Object.hasOwn(NAMED_ENTITIES, body) ? (NAMED_ENTITIES[body] ?? whole) : whole;
  });
}

// One scan over the markup: comments, style/script elements, tags and [sound:] references.
// Text between them is entity-decoded; media names are inserted already decoded.
const MARKUP =
  /<!--[\s\S]*?(?:-->|$)|<(style|script)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<\/?([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>|\[sound:([^\]]*)\]/gi;
const IMG_SRC = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const HAS_SCHEME = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/;

function mediaName(rawSrc: string): string | null {
  const src = decodeEntities(rawSrc).trim();
  if (src === '' || HAS_SCHEME.test(src)) return null;
  try {
    return decodeURIComponent(src);
  } catch {
    return src;
  }
}

function tagText(name: string, attributes: string): string {
  const tag = name.toLowerCase();
  if (tag === 'img') {
    const match = IMG_SRC.exec(attributes);
    const name = match ? mediaName(match[1] ?? match[2] ?? match[3] ?? '') : null;
    return name === null ? '' : ` ${name} `;
  }
  return BLOCK_TAGS.has(tag) ? ' ' : '';
}

/**
 * BR-053: removes tags (style/script with their content, comments), turns media references into
 * their file names, decodes entities, collapses whitespace (U+00A0 included) and trims.
 */
export function stripHtml(html: string): string {
  let out = '';
  let last = 0;
  for (const match of html.matchAll(MARKUP)) {
    out += decodeEntities(html.slice(last, match.index));
    last = match.index + match[0].length;
    const [, , tagName, attributes, sound] = match;
    if (sound !== undefined) out += decodeEntities(sound);
    else if (tagName !== undefined) out += tagText(tagName, attributes ?? '');
  }
  out += decodeEntities(html.slice(last));
  return out.replace(/\s+/g, ' ').trim();
}

const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/** BR-052: the stripped sort field; a finite decimal number is stored as a number. */
export function sortField(fields: readonly string[], sortf: number): string | number {
  const text = stripHtml(fields[sortf] ?? '');
  if (DECIMAL.test(text)) {
    const value = Number(text);
    if (Number.isFinite(value)) return value;
  }
  return text;
}

/** BR-070 step 3: every field stripped, NFC-normalised and lower-cased, joined by U+001F. */
export function searchText(fields: readonly string[]): string {
  return fields.map((field) => stripHtml(field).normalize('NFC').toLowerCase()).join('\u001f');
}

/** BR-061: the first 8 hex digits of the SHA-1 digest as an unsigned 32-bit integer. */
export function csumFromDigest(digest: Uint8Array): number {
  if (digest.length < 4) throw new RangeError('digest too short');
  const [a = 0, b = 0, c = 0, d = 0] = digest;
  return ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
}

/** SHA-1 of the UTF-8 bytes of a string; the worker passes Web Crypto. */
export type Sha1 = (text: string) => Promise<Uint8Array>;

export interface DerivedNoteFields {
  sfld: string | number;
  csum: number;
  searchText: string;
}

/** The derived fields of a note (BR-052, BR-061, BR-070). Call before a command transaction. */
export async function deriveNoteFields(
  fields: readonly string[],
  sortf: number,
  sha1: Sha1,
): Promise<DerivedNoteFields> {
  const digest = await sha1(stripHtml(fields[0] ?? ''));
  return { sfld: sortField(fields, sortf), csum: csumFromDigest(digest), searchText: searchText(fields) };
}

/** Anki's base91 alphabet for guids. */
export const GUID_ALPHABET =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&()*+,-./:;<=>?@[]^_`{|}~';
const GUID_LENGTH = 10;

/** 64 bits (8 bytes, big-endian) in base 91, left-padded with the alphabet's first character. */
export function guidFromBytes(bytes: Uint8Array): string {
  if (bytes.length !== 8) throw new RangeError('a guid needs 8 random bytes');
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  let out = '';
  while (value > 0n) {
    out = GUID_ALPHABET.charAt(Number(value % 91n)) + out;
    value /= 91n;
  }
  return out.padStart(GUID_LENGTH, GUID_ALPHABET.charAt(0));
}

/** A new note guid (BR-060); `fillRandom` fills the array with random bytes. */
export function newGuid(fillRandom: (bytes: Uint8Array<ArrayBuffer>) => void): string {
  const bytes = new Uint8Array(8);
  fillRandom(bytes);
  return guidFromBytes(bytes);
}
