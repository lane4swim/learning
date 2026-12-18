// BR-055 card CSS scoping, without eval: a small tokenizer splits the note type CSS into rules and
// at-rules. Selectors html, body, :root and :host become the card root; @import is removed;
// url() follows the media rules (BR-054); @font-face moves to a document-level stylesheet with
// family names prefixed per card view, so card fonts can never replace the app's fonts.
import { classifyUrl, RemovedSet, type RemovedKind } from './urls';

/** The element inside the shadow root that carries `card cardN nightMode …`. */
export const ROOT_SELECTOR = '.recall-root';

export interface ScopeOptions {
  mediaUrl: (name: string) => string;
  /** Prefix for font families defined by the card ("rc1-"). */
  fontPrefix: string;
  /** Families defined elsewhere for this card (renamed too). */
  knownFamilies: readonly string[];
}

export interface ScopedCss {
  css: string;
  /** @font-face rules for the document stylesheet. */
  fontFaces: string;
  /** Families the CSS defined with @font-face (original names). */
  families: string[];
  removed: RemovedKind[];
}

type Item = { kind: 'statement'; prelude: string } | { kind: 'block'; prelude: string; body: string };

/** Index after the string starting at `start` (a quote), honouring escapes. */
function skipString(text: string, start: number): number {
  const quote = text[start];
  let i = start + 1;
  while (i < text.length && text[i] !== quote) i += text[i] === '\\' ? 2 : 1;
  return Math.min(i + 1, text.length);
}

function stripComments(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const ch = css[i] ?? '';
    if (ch === '"' || ch === "'") {
      const end = skipString(css, i);
      out += css.slice(i, end);
      i = end;
    } else if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end < 0 ? css.length : end + 2;
      out += ' ';
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/** Splits a stylesheet (or a block's content) into top-level items. */
function parseItems(css: string): Item[] {
  const items: Item[] = [];
  let i = 0;
  let start = 0;
  let parens = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      i = skipString(css, i);
      continue;
    }
    if (ch === '(') parens += 1;
    else if (ch === ')') parens = Math.max(0, parens - 1);
    else if (parens === 0 && ch === ';') {
      const prelude = css.slice(start, i).trim();
      if (prelude.startsWith('@')) items.push({ kind: 'statement', prelude });
      start = i + 1;
    } else if (parens === 0 && ch === '}') {
      start = i + 1; // stray closing brace: skip
    } else if (parens === 0 && ch === '{') {
      let depth = 1;
      let j = i + 1;
      while (j < css.length && depth > 0) {
        const c = css[j];
        if (c === '"' || c === "'") {
          j = skipString(css, j);
          continue;
        }
        if (c === '{') depth += 1;
        else if (c === '}') depth -= 1;
        j += 1;
      }
      const body = css.slice(i + 1, depth === 0 ? j - 1 : j);
      items.push({ kind: 'block', prelude: css.slice(start, i).trim(), body });
      i = j;
      start = j;
      continue;
    }
    i += 1;
  }
  return items;
}

/** Splits at a separator outside strings, parentheses and brackets. */
function splitTop(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      i = skipString(text, i) - 1;
      continue;
    }
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (depth === 0 && ch === separator) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

const IDENT = /[\w-]/;

/** html, body, :root and :host (any form) → the card root, as type selectors only. */
export function scopeSelector(selector: string): string {
  let s = selector
    .replace(/:host-context\([^)]*\)/gi, ROOT_SELECTOR)
    .replace(/:host\([^)]*\)/gi, ROOT_SELECTOR)
    .replace(/:host(?![\w-])/gi, ROOT_SELECTOR)
    .replace(/:root(?![\w-])/gi, ROOT_SELECTOR);
  let out = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i] ?? '';
    if (ch === '"' || ch === "'") {
      const end = skipString(s, i);
      out += s.slice(i, end);
      i = end;
      continue;
    }
    if (ch === '[') {
      const end = s.indexOf(']', i);
      const stop = end < 0 ? s.length : end + 1;
      out += s.slice(i, stop);
      i = stop;
      continue;
    }
    const prev = out.at(-1) ?? '';
    const atStart = prev === '' || /[\s>+~(,]/.test(prev);
    const word = /^(html|body)(?![\w-])/i.exec(s.slice(i));
    if (atStart && word) {
      out += ROOT_SELECTOR;
      i += word[0].length;
      continue;
    }
    if (IDENT.test(ch) || ch === '.' || ch === '#' || ch === ':') {
      // Copy a whole identifier (with its prefix) so "div.body" or "#html" stay as written.
      const ident = /^[.#:]*[\w-]+/.exec(s.slice(i))?.[0] ?? ch;
      out += ident;
      i += ident.length;
      continue;
    }
    out += ch;
    i += 1;
  }
  s = out;
  const doubled = new RegExp(
    `${ROOT_SELECTOR.replace('.', '\\.')}(?:\\s*>\\s*|\\s+)${ROOT_SELECTOR.replace('.', '\\.')}(?![\\w-])`,
  );
  while (doubled.test(s)) s = s.replace(doubled, ROOT_SELECTOR);
  return s.trim();
}

function cssString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\a ')}"`;
}

function unescapeCss(value: string): string {
  return value.replace(/\\([0-9a-f]{1,6}\s?|[\s\S])/gi, (_, esc: string) => {
    const hex = /^[0-9a-f]{1,6}/i.exec(esc)?.[0];
    return hex ? String.fromCodePoint(Math.min(Number.parseInt(hex, 16), 0x10ffff) || 0xfffd) : esc;
  });
}

/** Rewrites every url(...) (and image-set strings) by the URL rules. */
export function rewriteCssUrls(
  text: string,
  mediaUrl: (name: string) => string,
  use: 'css' | 'font' = 'css',
): { text: string; removed: RemovedKind[] } {
  const removed = new RemovedSet();
  const verdict = (raw: string): string => {
    const result = classifyUrl(unescapeCss(raw), use, mediaUrl);
    if (result.keep) return `url(${cssString(result.value)})`;
    removed.add(result.kind === 'svgActive' ? 'unsafeUrl' : result.kind);
    return 'none';
  };
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i] ?? '';
    if (ch === '"' || ch === "'") {
      const end = skipString(text, i);
      const inImageSet = /image-set\(\s*(?:[^()]*,\s*)?$/i.test(out);
      out += inImageSet ? verdict(text.slice(i + 1, end - 1)) : text.slice(i, end);
      i = end;
      continue;
    }
    if (/^url\(/i.test(text.slice(i, i + 4))) {
      let j = i + 4;
      while (/\s/.test(text[j] ?? '')) j += 1;
      let raw: string;
      if (text[j] === '"' || text[j] === "'") {
        const end = skipString(text, j);
        raw = text.slice(j + 1, end - 1);
        j = end;
        while (j < text.length && text[j] !== ')') j += 1;
      } else {
        const start = j;
        let depth = 0;
        while (j < text.length && (text[j] !== ')' || depth > 0)) {
          if (text[j] === '(') depth += 1;
          else if (text[j] === ')') depth -= 1;
          j += text[j] === '\\' ? 2 : 1;
        }
        raw = text.slice(start, j).trim();
      }
      out += verdict(raw);
      i = j + 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return { text: out, removed: removed.list() };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Renames card font families in font-family / font declarations. */
export function renameFamilies(body: string, families: readonly string[], prefix: string): string {
  if (families.length === 0) return body;
  return splitTop(body, ';')
    .map((declaration) => {
      const colon = declaration.indexOf(':');
      if (colon < 0) return declaration;
      const property = declaration.slice(0, colon).trim().toLowerCase();
      if (property !== 'font-family' && property !== 'font') return declaration;
      let value = declaration.slice(colon + 1);
      for (const family of families) {
        const name = escapeRegExp(family);
        const renamed = cssString(prefix + family);
        value = value
          .replace(new RegExp(`(["'])${name}\\1`, 'gi'), renamed)
          .replace(new RegExp(`(^|,|\\s)${name}(?=\\s*(?:,|$|!))`, 'gi'), `$1${renamed}`);
      }
      return declaration.slice(0, colon + 1) + value;
    })
    .join(';');
}

const GROUPING = /^@(?:-webkit-)?(?:media|supports|container|layer|document|scope)\b/i;
const DROPPED_STATEMENTS = /^@(?:charset|namespace)\b/i;

function familyOf(body: string): string | null {
  for (const declaration of splitTop(body, ';')) {
    const colon = declaration.indexOf(':');
    if (colon < 0 || declaration.slice(0, colon).trim().toLowerCase() !== 'font-family') continue;
    const value = declaration.slice(colon + 1).trim();
    return unescapeCss(value.replace(/^(["'])([\s\S]*)\1$/, '$2')).trim() || null;
  }
  return null;
}

export function scopeCss(css: string, options: ScopeOptions): ScopedCss {
  const removed = new RemovedSet();
  const items = parseItems(stripComments(css));
  const families: string[] = [];
  for (const item of items) {
    if (item.kind === 'block' && /^@font-face$/i.test(item.prelude)) {
      const family = familyOf(item.body);
      if (family !== null && !families.includes(family)) families.push(family);
    }
  }
  const allFamilies = [...families, ...options.knownFamilies.filter((f) => !families.includes(f))];
  const fontFaces: string[] = [];

  const body = (text: string, use: 'css' | 'font' = 'css') => {
    const rewritten = rewriteCssUrls(text.trim(), options.mediaUrl, use);
    removed.addAll(rewritten.removed);
    return renameFamilies(rewritten.text, allFamilies, options.fontPrefix);
  };

  const emit = (list: Item[]): string[] => {
    const out: string[] = [];
    for (const item of list) {
      if (item.kind === 'statement') {
        if (/^@import\b/i.test(item.prelude)) removed.add('cssImport');
        else if (!DROPPED_STATEMENTS.test(item.prelude)) out.push(`${item.prelude};`);
        continue;
      }
      const { prelude } = item;
      if (/^@font-face$/i.test(prelude)) {
        fontFaces.push(`@font-face { ${body(item.body, 'font')} }`);
      } else if (GROUPING.test(prelude)) {
        out.push(`${prelude} {\n${emit(parseItems(item.body)).join('\n')}\n}`);
      } else if (prelude.startsWith('@')) {
        out.push(`${prelude} { ${body(item.body)} }`);
      } else if (prelude !== '') {
        const selectors = splitTop(prelude, ',')
          .map(scopeSelector)
          .filter((s) => s !== '');
        out.push(`${selectors.join(', ')} { ${body(item.body)} }`);
      }
    }
    return out;
  };

  const out = emit(items);
  return { css: out.join('\n'), fontFaces: fontFaces.join('\n'), families, removed: removed.list() };
}
