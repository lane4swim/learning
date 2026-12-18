// Three-valued evaluation of a compiled query (BR-070 step 3): `undefined` means the answer
// needs the record that is missing (the card for a card condition, the note for a note
// condition), so the executor can decide many notes or cards before reading the other store.
import type { Card, Note } from '../model/types';
import type { Compiled } from './compile';

export type Tri = boolean | undefined;

export function evaluate(node: Compiled, note: Note | undefined, card: Card | undefined): Tri {
  switch (node.kind) {
    case 'all':
      return true;
    case 'note':
      return note ? node.test(note) : undefined;
    case 'card':
      return card ? node.test(card) : undefined;
    case 'both':
      return note && card ? node.test(card, note) : undefined;
    case 'not': {
      const value = evaluate(node.child, note, card);
      return value === undefined ? undefined : !value;
    }
    case 'and': {
      let result: Tri = true;
      for (const child of node.children) {
        const value = evaluate(child, note, card);
        if (value === false) return false;
        if (value === undefined) result = undefined;
      }
      return result;
    }
    case 'or': {
      let result: Tri = false;
      for (const child of node.children) {
        const value = evaluate(child, note, card);
        if (value === true) return true;
        if (value === undefined) result = undefined;
      }
      return result;
    }
  }
}

/** True if the query reads cards at all (otherwise a note decides for all of its cards). */
export function needsCards(node: Compiled): boolean {
  switch (node.kind) {
    case 'card':
    case 'both':
      return true;
    case 'and':
    case 'or':
      return node.children.some(needsCards);
    case 'not':
      return needsCards(node.child);
    default:
      return false;
  }
}
