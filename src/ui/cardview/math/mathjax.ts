// FR-064: MathJax \(…\) and \[…\] rendered offline inside the card's shadow root (TeX input, SVG
// output, bundled). Loaded with import() by the card view only when a card contains a delimiter
// (NFR-PERF-005). Card TeX is untrusted (BR-054): only packages that cannot create links, classes,
// styles, ids or load code are registered (no html, autoload, require, unicode), nothing is
// fetched at run time (NFR-PRIV-001), and the generated nodes are scrubbed once more before they
// enter the card.
import { browserAdaptor } from 'mathjax-full/js/adaptors/browserAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import 'mathjax-full/js/input/tex/ams/AmsConfiguration.js';
import 'mathjax-full/js/input/tex/base/BaseConfiguration.js';
import 'mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js';
import 'mathjax-full/js/input/tex/braket/BraketConfiguration.js';
import 'mathjax-full/js/input/tex/cancel/CancelConfiguration.js';
import 'mathjax-full/js/input/tex/color/ColorConfiguration.js';
import 'mathjax-full/js/input/tex/mhchem/MhchemConfiguration.js';
import 'mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js';
import 'mathjax-full/js/input/tex/noundefined/NoUndefinedConfiguration.js';
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { SVG } from 'mathjax-full/js/output/svg.js';

/** The registered TeX packages; each one is imported above. */
export const TEX_PACKAGES = [
  'base',
  'ams',
  'newcommand',
  'noundefined',
  'boldsymbol',
  'color',
  'cancel',
  'braket',
  'mhchem',
] as const;

export interface MathSpan {
  start: number;
  end: number;
  tex: string;
  display: boolean;
}

const DELIMITERS = [
  { open: '\\(', close: '\\)', display: false },
  { open: '\\[', close: '\\]', display: true },
] as const;

/** Delimited TeX in a text, in order; an unclosed delimiter is left as text. */
export function findMath(text: string): MathSpan[] {
  const spans: MathSpan[] = [];
  let from = 0;
  for (;;) {
    let next: { at: number; delimiter: (typeof DELIMITERS)[number] } | null = null;
    for (const delimiter of DELIMITERS) {
      const at = text.indexOf(delimiter.open, from);
      if (at >= 0 && (next === null || at < next.at)) next = { at, delimiter };
    }
    if (next === null) return spans;
    const body = next.at + next.delimiter.open.length;
    const close = text.indexOf(next.delimiter.close, body);
    if (close < 0) return spans;
    const end = close + next.delimiter.close.length;
    spans.push({ start: next.at, end, tex: text.slice(body, close), display: next.delimiter.display });
    from = end;
  }
}

interface Engine {
  convert(tex: string, display: boolean): Element;
  styleSheet(): Element;
}

let engine: Engine | null = null;

function createEngine(): Engine {
  const adaptor = browserAdaptor();
  RegisterHTMLHandler(adaptor);
  const tex = new TeX({ packages: [...TEX_PACKAGES] });
  // fontCache 'none': every glyph is written as its own <path>. With a cache, glyphs are <use>
  // references to shared <defs>, and scrub() rightly removes every href, which left the glyphs
  // undrawn (only rules such as fraction bars showed).
  const svg = new SVG({ fontCache: 'none' });
  const doc = mathjax.document(document, { InputJax: tex, OutputJax: svg });
  return {
    convert: (source, display) => doc.convert(source, { display }) as Element,
    styleSheet: () => svg.styleSheet(doc) as Element,
  };
}

const SKIP = 'code, pre, style, script, textarea, mjx-container';
const DROP_ATTRIBUTE = /^(?:on|href$|xlink:href$|src$|srcset$|action$|formaction$)/i;

/** Belt and braces: the generated nodes keep no link, event handler, url() or foreign id/class. */
function scrub(node: Element): void {
  for (const element of [node, ...node.querySelectorAll('*')]) {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name;
      const value = attribute.value;
      if (DROP_ATTRIBUTE.test(name)) element.removeAttribute(name);
      else if (name === 'style' && /url\s*\(|expression\s*\(|@import/i.test(value)) element.removeAttribute(name);
      else if (name === 'id' && !value.startsWith('MJX-')) element.removeAttribute(name);
      else if (name === 'class' && value.split(/\s+/).some((c) => c !== '' && !/^(?:mjx-|MathJax)/.test(c))) {
        element.setAttribute(
          'class',
          value
            .split(/\s+/)
            .filter((c) => /^(?:mjx-|MathJax)/.test(c))
            .join(' '),
        );
      }
    }
  }
  for (const link of [...node.querySelectorAll('a')]) link.replaceWith(...link.childNodes);
}

function textNodes(root: Element): Text[] {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (!text.parentElement?.closest(SKIP)) nodes.push(text);
  }
  return nodes;
}

function errorNode(doc: Document, source: string): Element {
  const span = doc.createElement('span');
  span.className = 'recall-math-error';
  span.textContent = source;
  return span;
}

/**
 * Typesets delimited TeX in the text nodes of `root` (outside code, pre and style) and adds the
 * SVG style sheet to `shadow` once.
 */
export function typesetMath(root: Element, shadow: ShadowRoot): void {
  const nodes = textNodes(root).filter((text) => findMath(text.data).length > 0);
  if (nodes.length === 0) return;
  engine ??= createEngine();
  const doc = root.ownerDocument;
  for (const text of nodes) {
    const value = text.data;
    const parts: Node[] = [];
    let last = 0;
    for (const span of findMath(value)) {
      if (span.start > last) parts.push(doc.createTextNode(value.slice(last, span.start)));
      let node: Element;
      try {
        node = engine.convert(span.tex, span.display);
        scrub(node);
      } catch {
        node = errorNode(doc, value.slice(span.start, span.end));
      }
      parts.push(node);
      last = span.end;
    }
    if (last < value.length) parts.push(doc.createTextNode(value.slice(last)));
    text.replaceWith(...parts);
  }
  if (!shadow.querySelector('style[data-recall-math]')) {
    const style = doc.createElement('style');
    style.setAttribute('data-recall-math', '');
    style.textContent = engine.styleSheet().textContent;
    shadow.prepend(style);
  }
}
