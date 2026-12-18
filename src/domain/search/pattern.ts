// Wildcard patterns of FR-097: `*` any run of characters, `_` one character, `\*`, `\_`, `\\`
// literal. Matching is on NFC, lower-cased text, like Note.searchText (BR-070 step 3).

const SEP = '\u001f';

export const normalize = (text: string): string => text.normalize('NFC').toLowerCase();

/**
 * `contains`: the pattern occurs inside one field of a searchText (wildcards never cross the
 * field separator). `whole`: the pattern matches the whole string.
 */
export function matcher(pattern: string, mode: 'contains' | 'whole'): (text: string) => boolean {
  const source = normalize(pattern);
  let regex = '';
  let literal = '';
  let wild = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source.charAt(i);
    if (ch === '\\' && i + 1 < source.length) {
      i += 1;
      const next = source.charAt(i);
      literal += next;
      regex += escapeRegex(next);
    } else if (ch === '*' || ch === '_') {
      wild = true;
      const any = mode === 'contains' ? `[^${SEP}]` : '.';
      regex += ch === '*' ? `${any}*` : any;
    } else {
      literal += ch;
      regex += escapeRegex(ch);
    }
  }
  if (!wild) return mode === 'contains' ? (text) => text.includes(literal) : (text) => normalize(text) === literal;
  const compiled = new RegExp(mode === 'contains' ? regex : `^${regex}$`, 's');
  return mode === 'contains' ? (text) => compiled.test(text) : (text) => compiled.test(normalize(text));
}

function escapeRegex(ch: string): string {
  return /[.*+?^${}()|[\]\\/-]/.test(ch) ? `\\${ch}` : ch;
}
