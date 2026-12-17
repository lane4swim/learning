// Cloze deletions (FR-058, BR-051): {{cN::text}}, {{cN::text::hint}}, {{cN,M::text}}, nested.
type ClozeNode = string | { nums: Set<number>; children: ClozeNode[]; hint: string | undefined };

const OPEN = /^\{\{c(\d+(?:,\d+)*)::/;

interface Open {
  nums: Set<number>;
  children: ClozeNode[];
  raw: string;
}

/** Splits `children` at the last top-level "::" into content and hint. */
function splitHint(children: ClozeNode[]): { children: ClozeNode[]; hint: string | undefined } {
  for (let i = children.length - 1; i >= 0; i -= 1) {
    const node = children[i];
    if (typeof node !== 'string') continue;
    const at = node.lastIndexOf('::');
    if (at < 0) continue;
    const rest = children.slice(i + 1).map((n) => (typeof n === 'string' ? n : plain([n])));
    const before = node.slice(0, at);
    return {
      children: [...children.slice(0, i), ...(before === '' ? [] : [before])],
      hint: node.slice(at + 2) + rest.join(''),
    };
  }
  return { children, hint: undefined };
}

export function parseCloze(text: string): ClozeNode[] {
  const root: ClozeNode[] = [];
  const stack: Open[] = [];
  const push = (node: ClozeNode) => {
    const list = stack.at(-1)?.children ?? root;
    const last = list.at(-1);
    if (typeof node === 'string' && typeof last === 'string') list[list.length - 1] = last + node;
    else list.push(node);
  };
  let i = 0;
  let textStart = 0;
  const flush = (to: number) => {
    if (to > textStart) push(text.slice(textStart, to));
  };
  while (i < text.length) {
    const open = text.startsWith('{{c', i) ? OPEN.exec(text.slice(i)) : null;
    if (open) {
      flush(i);
      const nums = new Set(
        open[1]
          ?.split(',')
          .map(Number)
          .filter((n) => n >= 1),
      );
      stack.push({ nums, children: [], raw: open[0] });
      i += open[0].length;
      textStart = i;
    } else if (stack.length > 0 && text.startsWith('}}', i)) {
      flush(i);
      const done = stack.pop();
      if (done) push({ nums: done.nums, ...splitHint(done.children) });
      i += 2;
      textStart = i;
    } else {
      i += 1;
    }
  }
  flush(text.length);
  // Unterminated clozes stay text.
  while (stack.length > 0) {
    const open = stack.pop();
    if (!open) break;
    const parent = stack.at(-1)?.children ?? root;
    const literal: ClozeNode[] = [open.raw, ...open.children];
    for (const node of literal) {
      const last = parent.at(-1);
      if (typeof node === 'string' && typeof last === 'string') parent[parent.length - 1] = last + node;
      else parent.push(node);
    }
  }
  return root;
}

/** Content without cloze markup (nested clozes show their text, hints are dropped). */
function plain(nodes: readonly ClozeNode[]): string {
  return nodes.map((n) => (typeof n === 'string' ? n : plain(n.children))).join('');
}

function render(nodes: readonly ClozeNode[], n: number, front: boolean): string {
  return nodes
    .map((node) => {
      if (typeof node === 'string') return node;
      if (!node.nums.has(n)) return `<span class="cloze-inactive">${render(node.children, n, front)}</span>`;
      if (front) return `<span class="cloze">[${node.hint ?? '...'}]</span>`;
      return `<span class="cloze">${render(node.children, n, front)}</span>`;
    })
    .join('');
}

/** The field for card number `n` (ord + 1) on one side. */
export function renderCloze(text: string, n: number, side: 'front' | 'back'): string {
  return render(parseCloze(text), n, side === 'front');
}

/** The texts of the clozes with number `n`, in order. */
export function activeClozeTexts(text: string, n: number): string[] {
  const out: string[] = [];
  const walk = (nodes: readonly ClozeNode[]) => {
    for (const node of nodes) {
      if (typeof node === 'string') continue;
      if (node.nums.has(n)) out.push(plain(node.children));
      else walk(node.children);
    }
  };
  walk(parseCloze(text));
  return out;
}

/** All cloze numbers (≥ 1) in a text, nested ones included. */
export function clozeNumbers(text: string): Set<number> {
  const nums = new Set<number>();
  const walk = (nodes: readonly ClozeNode[]) => {
    for (const node of nodes) {
      if (typeof node === 'string') continue;
      for (const num of node.nums) nums.add(num);
      walk(node.children);
    }
  };
  walk(parseCloze(text));
  return nums;
}
