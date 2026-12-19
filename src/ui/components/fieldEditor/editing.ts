// Editing inside the closed shadow root (D-51). Commands use the browser's execCommand where it
// works; where it is missing or refuses (jsdom, an engine gap inside shadow trees), a Range-based
// fallback produces the same markup. The selection is read per engine: ShadowRoot.getSelection
// (Chromium), Selection.getComposedRanges (WebKit, newer engines) or the document selection
// (Firefox, which does not retarget it).

export type FormatCommand =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'subscript'
  | 'superscript'
  | 'insertUnorderedList'
  | 'insertOrderedList'
  | 'removeFormat';

const WRAP: Partial<Record<FormatCommand, string>> = {
  bold: 'b',
  italic: 'i',
  underline: 'u',
  subscript: 'sub',
  superscript: 'sup',
};

interface ComposedSelection {
  getComposedRanges?(...args: unknown[]): StaticRange[];
}

function inside(editable: HTMLElement, range: AbstractRange): boolean {
  return editable.contains(range.startContainer) && editable.contains(range.endContainer);
}

function toRange(doc: Document, value: AbstractRange): Range {
  const range = doc.createRange();
  range.setStart(value.startContainer, value.startOffset);
  range.setEnd(value.endContainer, value.endOffset);
  return range;
}

/** The selection inside `editable`, as a live Range, or null. */
export function readSelection(root: ShadowRoot, editable: HTMLElement): Range | null {
  const doc = editable.ownerDocument;
  const rootSelection = (root as ShadowRoot & { getSelection?(): Selection | null }).getSelection?.();
  if (rootSelection && rootSelection.rangeCount > 0) {
    const range = rootSelection.getRangeAt(0);
    if (inside(editable, range)) return range.cloneRange();
  }
  const selection = doc.getSelection();
  if (!selection) return null;
  const composed = selection as Selection & ComposedSelection;
  if (typeof composed.getComposedRanges === 'function') {
    for (const args of [[{ shadowRoots: [root] }], [root]]) {
      try {
        const [range] = composed.getComposedRanges(...args);
        if (range && inside(editable, range)) return toRange(doc, range);
      } catch {
        // The other signature (older WebKit takes the roots as arguments).
      }
    }
  }
  if (selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    if (inside(editable, range)) return range.cloneRange();
  }
  return null;
}

/** Makes `range` the document's selection (works for ranges inside shadow trees in browsers). */
export function applySelection(range: Range): void {
  const selection = range.startContainer.ownerDocument?.getSelection();
  if (!selection) return;
  try {
    // WebKit takes shadow-tree positions through setBaseAndExtent, not through addRange.
    selection.setBaseAndExtent(range.startContainer, range.startOffset, range.endContainer, range.endOffset);
    return;
  } catch {
    // Fall through to addRange.
  }
  try {
    selection.removeAllRanges();
    selection.addRange(range);
  } catch {
    // Some engines refuse ranges in shadow trees; the fallbacks work on the saved range.
  }
}

const sameRange = (a: AbstractRange, b: AbstractRange): boolean =>
  a.startContainer === b.startContainer &&
  a.startOffset === b.startOffset &&
  a.endContainer === b.endContainer &&
  a.endOffset === b.endOffset;

/**
 * Makes the browser's selection cover `range` (unless it already does). True when it does now,
 * so the browser's own editing commands apply there; false where the engine (or jsdom) cannot
 * select inside the shadow tree, and the Range-based fallbacks take over.
 */
export function ensureSelection(root: ShadowRoot, editable: HTMLElement, range: Range): boolean {
  const live = readSelection(root, editable);
  if (live && sameRange(live, range)) return true;
  applySelection(range);
  const after = readSelection(root, editable);
  return after !== null && sameRange(after, range);
}

/** Moves the caret back by `count` characters (Selection.modify, in all three engines). */
export function caretBack(root: ShadowRoot, count: number): void {
  const own = (root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection?.() ?? null;
  const selection: Partial<Selection> | null = own ?? root.ownerDocument.getSelection();
  if (typeof selection?.modify !== 'function') return;
  for (let i = 0; i < count; i += 1) selection.modify('move', 'backward', 'character');
}

// execCommand is deprecated but still the only way to edit with the browser's undo stack; every
// command has a Range-based fallback below.
/* eslint-disable @typescript-eslint/no-deprecated */
export function execute(doc: Document, command: string, value?: string): boolean {
  if (typeof doc.execCommand !== 'function') return false;
  try {
    return doc.execCommand(command, false, value);
  } catch {
    return false;
  }
}
/* eslint-enable @typescript-eslint/no-deprecated */

function wrap(range: Range, element: HTMLElement): Range {
  element.append(range.extractContents());
  range.insertNode(element);
  const after = element.ownerDocument.createRange();
  after.selectNodeContents(element);
  return after;
}

/** Inserts nodes at the range (replacing its content) and returns a collapsed range after them. */
export function insertNodes(range: Range, nodes: Node[]): Range {
  range.deleteContents();
  const doc = range.startContainer.ownerDocument ?? document;
  const fragment = doc.createDocumentFragment();
  fragment.append(...nodes);
  const last = fragment.lastChild;
  range.insertNode(fragment);
  const after = doc.createRange();
  if (last) after.setStartAfter(last);
  else after.setStart(range.startContainer, range.startOffset);
  after.collapse(true);
  return after;
}

/**
 * Runs a formatting command on `range` inside `editable`. Returns the range to keep as the
 * selection afterwards.
 */
export function format(
  editable: HTMLElement,
  range: Range,
  command: FormatCommand | 'foreColor' | 'createLink',
  value: string | undefined,
  native: boolean,
): Range {
  const doc = editable.ownerDocument;
  if (native && execute(doc, command, value)) {
    return readSelectionFallback(editable) ?? range;
  }
  const tag = WRAP[command as FormatCommand];
  if (tag) return wrap(range, doc.createElement(tag));
  switch (command) {
    case 'foreColor': {
      const span = doc.createElement('span');
      span.style.color = value ?? '';
      return wrap(range, span);
    }
    case 'createLink': {
      const link = doc.createElement('a');
      link.setAttribute('href', value ?? '');
      return wrap(range, link);
    }
    case 'insertUnorderedList':
    case 'insertOrderedList': {
      const list = doc.createElement(command === 'insertOrderedList' ? 'ol' : 'ul');
      const item = doc.createElement('li');
      list.append(item);
      item.append(range.extractContents());
      range.insertNode(list);
      const after = doc.createRange();
      after.selectNodeContents(item);
      return after;
    }
    case 'removeFormat': {
      const text = range.toString();
      return insertNodes(range, [doc.createTextNode(text)]);
    }
    default:
      return range;
  }
}

/** After execCommand: the document selection if it is inside the editable area. */
function readSelectionFallback(editable: HTMLElement): Range | null {
  const root = editable.getRootNode();
  return root instanceof ShadowRoot ? readSelection(root, editable) : null;
}

/** Serialises a range's content (a fragment of the editor, already sanitised) to HTML. */
export function rangeHtml(range: Range): string {
  const holder = range.startContainer.ownerDocument?.createElement('div');
  if (!holder) return '';
  holder.append(range.cloneContents());
  return holder.innerHTML;
}

/**
 * Wraps the range in `{{cN::…}}`. With an empty range the caret ends up between `::` and `}}`,
 * as in Anki, so the cloze text can be typed next.
 */
export function insertCloze(range: Range, n: number): Range {
  const doc = range.startContainer.ownerDocument ?? document;
  const open = `{{c${String(n)}::`;
  if (range.collapsed) {
    const text = doc.createTextNode(`${open}}}`);
    insertNodes(range, [text]);
    const caret = doc.createRange();
    caret.setStart(text, open.length);
    caret.collapse(true);
    return caret;
  }
  const content = range.extractContents();
  return insertNodes(range, [doc.createTextNode(open), content, doc.createTextNode('}}')]);
}
