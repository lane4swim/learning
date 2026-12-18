// BR-054 / BR-056 card sanitiser: DOMPurify with a fixed allowlist configuration (under test in
// sanitize.test.ts). It works on the rendered HTML string and returns new nodes, so the stored
// note and note type are never touched (FR-063). Removed content is reported by kind.
import DOMPurify, {
  type Config,
  type UponSanitizeAttributeHookEvent,
  type UponSanitizeElementHookEvent,
} from 'dompurify';
import { renameFamilies, rewriteCssUrls, scopeCss } from './scopeCss';
import { classifyUrl, RemovedSet, type RemovedKind, type UrlUse } from './urls';

export type { RemovedKind } from './urls';

/** Kinds that show the "Scripts in this card are disabled" indicator; remote resources show placeholders instead. */
export const INDICATOR_KINDS: readonly RemovedKind[] = [
  'script',
  'eventHandler',
  'javascriptUrl',
  'frame',
  'form',
  'meta',
  'template',
  'svgActive',
  'unsafeUrl',
];

export interface SanitizeOptions {
  mediaUrl: (name: string) => string;
  fontPrefix: string;
  /** Font families of the note type CSS (renamed in style elements and attributes). */
  knownFamilies: readonly string[];
}

export interface SanitizedCard {
  fragment: DocumentFragment;
  removed: RemovedKind[];
  /** @font-face rules from <style> elements, for the document stylesheet. */
  fontFaces: string;
}

const HTML_TAGS = [
  'a',
  'abbr',
  'address',
  'article',
  'aside',
  'audio',
  'b',
  'bdi',
  'bdo',
  'big',
  'blockquote',
  'br',
  'caption',
  'center',
  'cite',
  'code',
  'col',
  'colgroup',
  'data',
  'dd',
  'del',
  'details',
  'dfn',
  'div',
  'dl',
  'dt',
  'em',
  'figcaption',
  'figure',
  'font',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'i',
  'img',
  'ins',
  'kbd',
  'label',
  'li',
  'main',
  'mark',
  'ol',
  'p',
  'picture',
  'pre',
  'q',
  'rp',
  'rt',
  'ruby',
  's',
  'samp',
  'section',
  'small',
  'source',
  'span',
  'strike',
  'strong',
  'style',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'time',
  'tr',
  'track',
  'tt',
  'u',
  'ul',
  'var',
  'video',
  'wbr',
];

/** BR-056 (lower case: DOMPurify compares lower-cased names in HTML documents). */
const SVG_TAGS = [
  'svg',
  'g',
  'defs',
  'symbol',
  'use',
  'path',
  'line',
  'polyline',
  'polygon',
  'rect',
  'circle',
  'ellipse',
  'text',
  'tspan',
  'title',
  'desc',
  'clippath',
  'mask',
  'lineargradient',
  'radialgradient',
  'stop',
  'marker',
  'pattern',
  'style',
  'image',
];

const REMOVED_ELEMENT_KIND: Record<string, RemovedKind> = {
  script: 'script',
  iframe: 'frame',
  frame: 'frame',
  frameset: 'frame',
  object: 'frame',
  embed: 'frame',
  applet: 'frame',
  portal: 'frame',
  form: 'form',
  input: 'form',
  button: 'form',
  textarea: 'form',
  select: 'form',
  meta: 'meta',
  base: 'meta',
  link: 'meta',
  template: 'template',
  foreignobject: 'svgActive',
  animate: 'svgActive',
  animatemotion: 'svgActive',
  animatetransform: 'svgActive',
  animatecolor: 'svgActive',
  set: 'svgActive',
  mpath: 'svgActive',
  discard: 'svgActive',
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const URL_ATTRS = new Set([
  'href',
  'xlink:href',
  'src',
  'poster',
  'action',
  'formaction',
  'background',
  'data',
  'cite',
  'longdesc',
  'usemap',
  'ping',
  'dynsrc',
  'lowsrc',
  'srcset',
  'imagesrcset',
]);

const CONFIG: Config & { RETURN_DOM_FRAGMENT: true } = {
  ALLOWED_TAGS: [...HTML_TAGS, ...SVG_TAGS],
  ADD_ATTR: ['xlink:href'],
  FORBID_ATTR: ['srcdoc', 'action', 'formaction', 'ping'],
  ADD_FORBID_CONTENTS: [
    'iframe',
    'frame',
    'frameset',
    'object',
    'embed',
    'applet',
    'noscript',
    'template',
    'form',
    'select',
    'textarea',
    'button',
    'animate',
    'animatemotion',
    'animatetransform',
    'set',
    'foreignobject',
    'math',
  ],
  ALLOW_UNKNOWN_PROTOCOLS: false,
  // DOMPurify's default pattern plus blob: (URL attributes are decided by the hook before this check;
  // the pattern also guards every other attribute value, so it keeps the default's non-URL branch).
  ALLOWED_URI_REGEXP: /^(?:blob:|data:image\/|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  FORCE_BODY: true,
  RETURN_DOM_FRAGMENT: true,
};

interface Pass {
  options: SanitizeOptions;
  removed: RemovedSet;
  remoteImages: Set<Element>;
}

let purifier: ReturnType<typeof DOMPurify> | null = null;
let current: Pass | null = null;

function urlUse(element: Element, attribute: string): UrlUse {
  const tag = element.localName.toLowerCase();
  if (element.namespaceURI === SVG_NS) return tag === 'image' ? 'image' : 'svgRef';
  if (attribute === 'href') return 'link';
  if (tag === 'img' || attribute === 'poster' || attribute === 'background') return 'image';
  return 'media';
}

function onElement(node: Node, data: UponSanitizeElementHookEvent): void {
  if (!current || data.allowedTags[data.tagName]) return;
  const kind = REMOVED_ELEMENT_KIND[data.tagName];
  if (kind) current.removed.add(kind);
  else if (node instanceof Element && node.namespaceURI === SVG_NS) current.removed.add('svgActive');
}

function onAttribute(node: Element, data: UponSanitizeAttributeHookEvent): void {
  const pass = current;
  if (!pass) return;
  const name = data.attrName;
  if (name.startsWith('on')) {
    pass.removed.add('eventHandler');
    data.keepAttr = false;
    return;
  }
  if (name === 'style') {
    const rewritten = rewriteCssUrls(data.attrValue, pass.options.mediaUrl);
    pass.removed.addAll(rewritten.removed);
    data.attrValue = renameFamilies(rewritten.text, pass.options.knownFamilies, pass.options.fontPrefix);
    return;
  }
  if (!URL_ATTRS.has(name)) return;
  if (
    name === 'srcset' ||
    name === 'imagesrcset' ||
    name === 'action' ||
    name === 'formaction' ||
    name === 'ping' ||
    name === 'data'
  ) {
    if (/(^|[\s,])(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(data.attrValue)) pass.removed.add('remoteUrl');
    data.keepAttr = false;
    return;
  }
  const use = urlUse(node, name);
  const verdict = classifyUrl(data.attrValue, use, pass.options.mediaUrl);
  if (verdict.keep) {
    // DOMPurify keeps the original value with forceKeepAttr, so a rewritten value goes through its
    // URI check instead (ALLOWED_URI_REGEXP admits what classifyUrl produces).
    if (verdict.value === data.attrValue) data.forceKeepAttr = true;
    else data.attrValue = verdict.value;
    return;
  }
  data.keepAttr = false;
  // javascript: in an SVG link is still a script URL; other SVG references are BR-056 removals.
  const kind =
    use === 'svgRef' && /^\s*(?:java|vb)script:/i.test(data.attrValue.replace(/[\t\n\r]/g, ''))
      ? 'javascriptUrl'
      : verdict.kind;
  pass.removed.add(kind);
  if (kind === 'remoteUrl' && use === 'image' && node.namespaceURI !== SVG_NS) pass.remoteImages.add(node);
}

function instance(): ReturnType<typeof DOMPurify> {
  if (purifier) return purifier;
  const created = DOMPurify(window);
  created.addHook('uponSanitizeElement', onElement);
  created.addHook('uponSanitizeAttribute', onAttribute);
  purifier = created;
  return created;
}

/** BR-054: sanitises rendered card HTML into new nodes; nothing is executed or loaded. */
export function sanitizeCard(html: string, options: SanitizeOptions): SanitizedCard {
  const pass: Pass = { options, removed: new RemovedSet(), remoteImages: new Set() };
  current = pass;
  let sanitized: DocumentFragment | null;
  try {
    sanitized = instance().sanitize(html, CONFIG);
  } finally {
    current = null;
  }
  const fragment = sanitized ?? document.createDocumentFragment();

  for (const img of pass.remoteImages) {
    if (!fragment.contains(img)) continue;
    const placeholder = img.ownerDocument.createElement('span');
    placeholder.setAttribute('data-recall-remote', 'image');
    placeholder.className = 'recall-remote';
    img.replaceWith(placeholder);
  }

  const fontFaces: string[] = [];
  for (const style of fragment.querySelectorAll('style')) {
    const scoped = scopeCss(style.textContent, options);
    pass.removed.addAll(scoped.removed);
    if (scoped.fontFaces !== '') fontFaces.push(scoped.fontFaces);
    style.textContent = scoped.css;
  }
  return { fragment, removed: pass.removed.list(), fontFaces: fontFaces.join('\n') };
}
