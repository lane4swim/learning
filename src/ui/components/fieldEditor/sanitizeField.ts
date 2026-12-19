// D-51 rich-text profile (§10.4, §12 SEC-002): field HTML passes this DOMPurify profile before it
// enters the field editor and again before it is saved. It keeps formatting, lists, tables,
// links (http, https, mailto) and local images (media names, data:image) and removes everything
// else: scripts, event handlers, javascript: and remote URLs, iframes, forms, style elements and
// CSS that loads anything. In the editor, images point at the service-worker media route
// (FR-061); in stored HTML they are bare media names (FR-052).
import DOMPurify, { type Config } from 'dompurify';

const TAGS = [
  'a',
  'abbr',
  'b',
  'big',
  'blockquote',
  'br',
  'caption',
  'center',
  'cite',
  'code',
  'col',
  'colgroup',
  'dd',
  'del',
  'div',
  'dl',
  'dt',
  'em',
  'font',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'ins',
  'kbd',
  'li',
  'mark',
  'ol',
  'p',
  'pre',
  'q',
  'rp',
  'rt',
  'ruby',
  's',
  'small',
  'span',
  'strike',
  'strong',
  'sub',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
];

const ATTRIBUTES = [
  'align',
  'alt',
  'class',
  'color',
  'colspan',
  'dir',
  'face',
  'height',
  'href',
  'lang',
  'rowspan',
  'size',
  'src',
  'start',
  'style',
  'title',
  'type',
  'valign',
  'width',
];

const CONFIG: Config = {
  ALLOWED_TAGS: TAGS,
  ALLOWED_ATTR: ATTRIBUTES,
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  KEEP_CONTENT: true,
  // URLs are checked by the hook below, per element.
  ALLOWED_URI_REGEXP: /^/,
};

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const LINK_SCHEMES = new Set(['http', 'https', 'mailto']);
/** CSS that loads something or runs code (old IE expressions, bindings). */
const UNSAFE_CSS = /url\s*\(|expression\s*\(|@import|behavior\s*:|-moz-binding|javascript:|image-set\s*\(/i;

/** URL of a media file: the service-worker route below the app's base (FR-061). */
export function mediaUrl(name: string): string {
  return `${import.meta.env.BASE_URL}media/${encodeURIComponent(name)}`;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** The media name behind a media-route URL (relative to the origin or absolute), else null. */
export function mediaNameOf(src: string): string | null {
  const prefix = `${import.meta.env.BASE_URL}media/`;
  const origin = typeof location === 'undefined' ? '' : location.origin;
  const path = origin !== '' && src.startsWith(`${origin}/`) ? src.slice(origin.length) : src;
  if (!path.startsWith(prefix)) return null;
  const name = path.slice(prefix.length);
  return name === '' || name.includes('/') ? null : decode(name);
}

/** Browsers ignore tabs, newlines and leading control characters in URLs. */
function normaliseUrl(raw: string): string {
  return (
    raw
      .replace(/[\t\n\r]/g, '')
      // eslint-disable-next-line no-control-regex
      .replace(/^[\u0000-\u0020]+/, '')
      .trim()
  );
}

/** A local image source in stored form (a media name or data:image), or null. */
function imageName(raw: string): string | null {
  const url = normaliseUrl(raw);
  const fromRoute = mediaNameOf(url);
  if (fromRoute !== null) return fromRoute;
  if (/^data:image\//i.test(url)) return url;
  if (url === '' || url.startsWith('/') || url.startsWith('?') || url.startsWith('#') || url.startsWith('\\')) {
    return null;
  }
  return SCHEME.test(url) ? null : decode(url);
}

function linkTarget(raw: string): string | null {
  const url = normaliseUrl(raw);
  if (url.startsWith('#')) return url;
  const scheme = SCHEME.exec(url)?.[1]?.toLowerCase();
  return scheme !== undefined && LINK_SCHEMES.has(scheme) ? url : null;
}

type Mode = 'store' | 'display';

function createPurifier(mode: Mode) {
  const purifier = DOMPurify(window);
  purifier.addHook('afterSanitizeAttributes', (node) => {
    const element = node;
    const tag = element.tagName.toLowerCase();
    if (element.hasAttribute('style') && UNSAFE_CSS.test(element.getAttribute('style') ?? '')) {
      element.removeAttribute('style');
    }
    if (tag === 'a') {
      const href = element.getAttribute('href');
      if (href !== null) {
        const target = linkTarget(href);
        if (target === null) element.removeAttribute('href');
      }
    } else if (element.hasAttribute('href')) {
      element.removeAttribute('href');
    }
    if (tag === 'img') {
      const name = imageName(element.getAttribute('src') ?? '');
      if (name === null) {
        element.remove();
        return;
      }
      element.setAttribute('src', mode === 'display' && !name.startsWith('data:') ? mediaUrl(name) : name);
    } else if (element.hasAttribute('src')) {
      element.removeAttribute('src');
    }
  });
  return purifier;
}

let storePurifier: ReturnType<typeof createPurifier> | undefined;
let displayPurifier: ReturnType<typeof createPurifier> | undefined;

/** Field HTML in stored form, cleaned by the rich-text profile. */
export function sanitizeField(html: string): string {
  storePurifier ??= createPurifier('store');
  return storePurifier.sanitize(html, CONFIG);
}

/**
 * Field HTML as nodes for the editor: cleaned by the profile in an inert document, with images
 * pointing at the media route. Nothing is parsed in, or loaded by, the live document.
 */
export function fieldToDisplay(html: string): DocumentFragment {
  displayPurifier ??= createPurifier('display');
  return displayPurifier.sanitize(html, { ...CONFIG, RETURN_DOM_FRAGMENT: true }) ?? document.createDocumentFragment();
}

/** The editor's HTML back in stored form (media names), cleaned again by the profile. */
export function displayToField(html: string): string {
  return sanitizeField(html);
}

/** Anki's cloze numbering: the next number after the highest in the note, or with `same` the highest. */
export function clozeNumber(fields: readonly string[], same: boolean): number {
  let highest = 0;
  for (const field of fields) {
    for (const match of field.matchAll(/\{\{c(\d+)::/g)) highest = Math.max(highest, Number(match[1]));
  }
  return same ? Math.max(highest, 1) : highest + 1;
}

/** True when a field shows nothing: no text other than whitespace and no image. */
export function isEmptyField(html: string): boolean {
  if (/<img\b/i.test(html)) return false;
  const text = html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ')
    .trim();
  return text === '';
}
