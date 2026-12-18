// BR-070 step 2: choose the most selective index-backed condition among the required conjuncts
// (deck, tag, note, is/prop:due, flag, nid, cid); without one, scan the primary store.
import type { Compiled, IndexAccess } from './compile';

export type { IndexAccess };

export type Plan = { kind: 'index'; access: IndexAccess } | { kind: 'scan' };

/** Index accesses of the conditions every match must satisfy (the root and nested ANDs). */
export function indexConditions(node: Compiled): IndexAccess[] {
  if (node.kind === 'and') return node.children.flatMap(indexConditions);
  if ((node.kind === 'note' || node.kind === 'card') && node.index) return [node.index];
  return [];
}

/**
 * Picks the access whose estimated key count is the smallest fraction of its store; the first
 * wins a tie. `estimates[i]` is the number of keys `accesses[i]` reads.
 */
export function choosePlan(
  accesses: readonly IndexAccess[],
  estimates: readonly number[],
  totals: { cards: number; notes: number },
): Plan {
  let best: { access: IndexAccess; fraction: number } | undefined;
  accesses.forEach((access, i) => {
    const fraction = (estimates[i] ?? Infinity) / Math.max(1, totals[access.store]);
    if (!best || fraction < best.fraction) best = { access, fraction };
  });
  return best ? { kind: 'index', access: best.access } : { kind: 'scan' };
}
