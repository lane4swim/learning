// Tags (FR-051, D-52): stored as string[]; a tag has no whitespace; tags compare
// case-insensitively and the first spelling wins; `a::b` is a child of `a`.

const SEPARATOR = '::';
const WHITESPACE = /\s+/u;

const key = (tag: string): string => tag.toLowerCase();

/** Splits on whitespace, drops empties and keeps the first spelling of case-insensitive duplicates. */
export function normaliseTags(input: string | readonly string[]): string[] {
  const parts = (typeof input === 'string' ? [input] : input).flatMap((entry) => entry.split(WHITESPACE));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of parts) {
    if (tag === '' || seen.has(key(tag))) continue;
    seen.add(key(tag));
    out.push(tag);
  }
  return out;
}

export function sameTag(a: string, b: string): boolean {
  return key(a) === key(b);
}

/** True when `tag` is `parent` or one of its children (`parent::…`), case-insensitively. */
export function tagMatches(tag: string, parent: string): boolean {
  const t = key(tag);
  const p = key(parent);
  return t === p || t.startsWith(p + SEPARATOR);
}

/** Renames `from` and its children to `to` in a tag list; duplicates the rename creates merge. */
export function renameTagIn(tags: readonly string[], from: string, to: string): string[] {
  return normaliseTags(tags.map((tag) => (tagMatches(tag, from) ? to + tag.slice(from.length) : tag)));
}
