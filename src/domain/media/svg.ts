// BR-056 rule for SVG media files (FR-136, D-19): an own allowlist sanitiser, because the worker
// has no DOM (DOMPurify stays for card HTML in the page, IU-031). The file is parsed as XML by
// this module (no DOM, no eval), only allowlisted elements and attributes are written back, and
// the kinds of removed content are reported (for FR-063 and import reports). A file that does
// not parse is refused as a whole, so nothing half-cleaned is ever stored.
import { isMediaName } from './names';

export type RemovedKind =
  | 'attribute'
  | 'doctype'
  | 'element'
  | 'entity'
  | 'event-handler'
  | 'external-href'
  | 'foreignObject'
  | 'image'
  | 'processing-instruction'
  | 'script'
  | 'smil';

export type CleanResult =
  { ok: true; svg: string; removed: RemovedKind[] } | { ok: false; message: string; position: number };

const ELEMENTS = new Set([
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
  'clipPath',
  'mask',
  'linearGradient',
  'radialGradient',
  'stop',
  'marker',
  'pattern',
  'style',
  'image',
]);

const SMIL = new Set(['animate', 'animateMotion', 'animateTransform', 'animateColor', 'set']);

const ATTRIBUTES = new Set([
  // core and namespaces
  'id',
  'class',
  'style',
  'lang',
  'xml:lang',
  'xml:space',
  'xmlns',
  'xmlns:xlink',
  'version',
  'baseProfile',
  'role',
  // geometry
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'fx',
  'fy',
  'fr',
  'dx',
  'dy',
  'width',
  'height',
  'd',
  'points',
  'pathLength',
  'viewBox',
  'preserveAspectRatio',
  'transform',
  'transform-origin',
  // presentation
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-opacity',
  'opacity',
  'color',
  'display',
  'visibility',
  'overflow',
  'clip-path',
  'clip-rule',
  'mask',
  'marker-start',
  'marker-mid',
  'marker-end',
  'stop-color',
  'stop-opacity',
  'paint-order',
  'vector-effect',
  'shape-rendering',
  'text-rendering',
  'image-rendering',
  'color-interpolation',
  'mix-blend-mode',
  'isolation',
  'font-family',
  'font-size',
  'font-size-adjust',
  'font-stretch',
  'font-style',
  'font-variant',
  'font-weight',
  'text-anchor',
  'text-decoration',
  'dominant-baseline',
  'alignment-baseline',
  'baseline-shift',
  'letter-spacing',
  'word-spacing',
  'writing-mode',
  'direction',
  'unicode-bidi',
  'rotate',
  'textLength',
  'lengthAdjust',
  // gradients, patterns, clip paths, masks, markers
  'offset',
  'gradientUnits',
  'gradientTransform',
  'spreadMethod',
  'patternUnits',
  'patternContentUnits',
  'patternTransform',
  'clipPathUnits',
  'maskUnits',
  'maskContentUnits',
  'markerWidth',
  'markerHeight',
  'markerUnits',
  'refX',
  'refY',
  'orient',
  // style element
  'type',
  'media',
]);

const HREF = new Set(['href', 'xlink:href']);
/** Deeper documents are refused instead of risking the stack. */
const MAX_DEPTH = 256;

interface ElementNode {
  kind: 'element';
  name: string;
  attributes: Array<[string, string]>;
  children: Node[];
}
type Node = ElementNode | { kind: 'text'; value: string };

class ParseError extends Error {
  constructor(
    message: string,
    readonly position: number,
  ) {
    super(message);
  }
}

const PREDEFINED: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const NAME = /[\p{L}_:][\p{L}\p{N}_:.-]*/uy;
const SPACE = /\s*/y;

function parse(source: string, removed: Set<RemovedKind>): ElementNode {
  let pos = 0;
  const stack: ElementNode[] = [];
  // Assigned inside the helpers below; the cast keeps TypeScript from narrowing it to null.
  let root = null as ElementNode | null;
  let rootClosed = false;

  const fail = (message: string, at = pos): never => {
    throw new ParseError(message, at);
  };

  const readName = (): string => {
    NAME.lastIndex = pos;
    const match = NAME.exec(source);
    if (!match) return fail('Expected a name');
    pos += match[0].length;
    return match[0];
  };

  const skipSpace = (): number => {
    SPACE.lastIndex = pos;
    const match = SPACE.exec(source);
    const length = match ? match[0].length : 0;
    pos += length;
    return length;
  };

  const decode = (raw: string, at: number): string =>
    raw.replace(/&([^;&]*);|&/g, (whole: string, ref: string | undefined, offset: number) => {
      if (ref === undefined) return fail('Unescaped "&"', at + offset);
      const predefined = PREDEFINED[ref];
      if (predefined !== undefined) return predefined;
      const numeric = /^#(?:x([0-9a-fA-F]+)|([0-9]+))$/.exec(ref);
      if (numeric) {
        const code = numeric[1] === undefined ? Number(numeric[2]) : parseInt(numeric[1], 16);
        if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
          return fail(`Invalid character reference ${whole}`, at + offset);
        }
        return String.fromCodePoint(code);
      }
      if (!/^[\p{L}_:][\p{L}\p{N}_:.-]*$/u.test(ref)) return fail(`Invalid entity reference ${whole}`, at + offset);
      removed.add('entity');
      return '';
    });

  const addText = (value: string, at: number): void => {
    const parent = stack.at(-1);
    if (!parent) {
      if (value.trim() !== '') fail('Text outside the root element', at);
      return;
    }
    if (value !== '') parent.children.push({ kind: 'text', value });
  };

  const skipDoctype = (): void => {
    const start = pos;
    if (root) fail('DOCTYPE after the root element');
    let inSubset = false;
    let quote: string | null = null;
    for (pos += '<!DOCTYPE'.length; pos < source.length; pos += 1) {
      const ch = source[pos];
      if (quote !== null) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '[') {
        inSubset = true;
      } else if (ch === ']') {
        inSubset = false;
      } else if (ch === '>' && !inSubset) {
        pos += 1;
        removed.add('doctype');
        return;
      }
    }
    fail('Unterminated DOCTYPE', start);
  };

  const readStartTag = (): void => {
    const start = pos;
    pos += 1;
    const name = readName();
    if (rootClosed || (stack.length === 0 && root)) fail('More than one root element', start);
    const element: ElementNode = { kind: 'element', name, attributes: [], children: [] };
    for (;;) {
      const spaced = skipSpace() > 0;
      if (source.startsWith('/>', pos)) {
        pos += 2;
        attach(element, start);
        if (stack.length === 0) rootClosed = true;
        return;
      }
      if (source[pos] === '>') {
        pos += 1;
        attach(element, start);
        stack.push(element);
        if (stack.length > MAX_DEPTH) fail('Elements nested too deeply', start);
        return;
      }
      if (!spaced) fail('Expected whitespace, ">" or "/>"');
      const attrAt = pos;
      const attr = readName();
      skipSpace();
      if (source[pos] !== '=') fail('Expected "=" after an attribute name');
      pos += 1;
      skipSpace();
      const quote = source[pos];
      if (quote !== '"' && quote !== "'") fail('Expected a quoted attribute value');
      const end = source.indexOf(quote ?? '"', pos + 1);
      if (end < 0) fail('Unterminated attribute value', attrAt);
      const raw = source.slice(pos + 1, end);
      if (raw.includes('<')) fail('"<" in an attribute value', pos);
      if (element.attributes.some(([n]) => n === attr)) fail(`Duplicate attribute ${attr}`, attrAt);
      element.attributes.push([attr, decode(raw, pos + 1)]);
      pos = end + 1;
    }
  };

  const attach = (element: ElementNode, at: number): void => {
    const parent = stack.at(-1);
    if (parent) parent.children.push(element);
    else if (root) fail('More than one root element', at);
    else root = element;
  };

  const readEndTag = (): void => {
    const start = pos;
    pos += 2;
    const name = readName();
    skipSpace();
    if (source[pos] !== '>') fail('Expected ">"');
    pos += 1;
    const open = stack.pop();
    if (open?.name !== name) fail(`</${name}> does not close ${open ? `<${open.name}>` : 'any element'}`, start);
    if (stack.length === 0) rootClosed = true;
  };

  while (pos < source.length) {
    const lt = source.indexOf('<', pos);
    if (lt < 0 || lt > pos) {
      const end = lt < 0 ? source.length : lt;
      addText(decode(source.slice(pos, end), pos), pos);
      pos = end;
      continue;
    }
    if (source.startsWith('<!--', pos)) {
      const end = source.indexOf('-->', pos + 4);
      if (end < 0) fail('Unterminated comment');
      pos = end + 3;
    } else if (source.startsWith('<![CDATA[', pos)) {
      const end = source.indexOf(']]>', pos + 9);
      if (end < 0) fail('Unterminated CDATA section');
      if (stack.length === 0) fail('CDATA outside the root element');
      addText(source.slice(pos + 9, end), pos);
      pos = end + 3;
    } else if (source.startsWith('<!DOCTYPE', pos)) {
      skipDoctype();
    } else if (source.startsWith('<?', pos)) {
      const end = source.indexOf('?>', pos + 2);
      if (end < 0) fail('Unterminated processing instruction');
      const target = /^[^\s?]*/.exec(source.slice(pos + 2, end))?.[0] ?? '';
      if (target.toLowerCase() !== 'xml') removed.add('processing-instruction');
      pos = end + 2;
    } else if (source.startsWith('</', pos)) {
      readEndTag();
    } else {
      readStartTag();
    }
  }

  const open = stack.at(-1);
  if (open) fail(`Unclosed element <${open.name}>`);
  if (!root) return fail('No root element', 0);
  const element: ElementNode = root;
  if (element.name !== 'svg') fail(`The root element is <${element.name}>, not <svg>`, 0);
  return element;
}

const escapeText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function hrefsOf(element: ElementNode): string[] {
  return element.attributes.filter(([name]) => HREF.has(name)).map(([, value]) => value);
}

/** The kind an element is removed as, or null if it is kept. */
function removedAs(element: ElementNode): RemovedKind | null {
  const { name } = element;
  if (name === 'script') return 'script';
  if (name === 'foreignObject') return 'foreignObject';
  if (SMIL.has(name)) return 'smil';
  if (name === 'image') {
    const hrefs = hrefsOf(element);
    return hrefs.length > 0 && hrefs.every(isMediaName) ? null : 'image';
  }
  return ELEMENTS.has(name) ? null : 'element';
}

function keptAttribute(element: ElementNode, name: string, value: string, removed: Set<RemovedKind>): boolean {
  if (/^on/i.test(name)) {
    removed.add('event-handler');
    return false;
  }
  if (HREF.has(name)) {
    if (value.startsWith('#') || element.name === 'image') return true; // image hrefs were checked by removedAs
    removed.add('external-href');
    return false;
  }
  if (ATTRIBUTES.has(name) || /^(data|aria)-[a-z0-9-]+$/.test(name)) return true;
  removed.add('attribute');
  return false;
}

function serialise(element: ElementNode, removed: Set<RemovedKind>): string {
  const kind = removedAs(element);
  if (kind) {
    removed.add(kind);
    return '';
  }
  let out = `<${element.name}`;
  for (const [name, value] of element.attributes) {
    if (keptAttribute(element, name, value, removed)) out += ` ${name}="${escapeAttribute(value)}"`;
  }
  const inner = element.children
    .map((child) => (child.kind === 'text' ? escapeText(child.value) : serialise(child, removed)))
    .join('');
  return inner === '' ? `${out}/>` : `${out}>${inner}</${element.name}>`;
}

/** BR-056 file rule: returns the cleaned SVG text and what was removed, or a parse error. */
export function cleanSvg(source: string): CleanResult {
  const removed = new Set<RemovedKind>();
  try {
    const root = parse(source, removed);
    const svg = serialise(root, removed);
    return { ok: true, svg, removed: [...removed].sort() };
  } catch (error) {
    if (error instanceof ParseError) return { ok: false, message: error.message, position: error.position };
    throw error;
  }
}
