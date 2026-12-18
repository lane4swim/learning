// Resolves an AST against the collection catalog (decks, note types, tags, day) into predicates
// on notes and cards, each with the index that can produce its candidates (BR-070 step 2).
import type { Card, Deck, Note, Notetype } from '../model/types';
import type { CardState, Comparison, SearchNode } from './ast';
import { matcher, normalize } from './pattern';

export type KeyValue = number | string | KeyValue[];

export interface KeyRange {
  lower?: KeyValue;
  upper?: KeyValue;
  lowerOpen?: true;
  upperOpen?: true;
}

export type IndexName = 'sched' | 'queueDue' | 'flags' | 'tags' | 'mid' | 'primary';

/** An index read whose keys are a superset (`exact: false`) or exactly the set of a condition. */
export interface IndexAccess {
  condition: 'deck' | 'tag' | 'note' | 'is' | 'prop' | 'flag' | 'nid' | 'cid';
  store: 'cards' | 'notes';
  index: IndexName;
  ranges: KeyRange[];
  exact: boolean;
}

export type Compiled =
  | { kind: 'all' }
  | { kind: 'and' | 'or'; children: Compiled[] }
  | { kind: 'not'; child: Compiled }
  | { kind: 'note'; test: (note: Note) => boolean; index?: IndexAccess }
  | { kind: 'card'; test: (card: Card) => boolean; index?: IndexAccess }
  | { kind: 'both'; test: (card: Card, note: Note) => boolean };

export interface SearchCatalog {
  decks: ReadonlyArray<Pick<Deck, 'id' | 'name' | 'dyn'>>;
  notetypes: readonly Notetype[];
  /** Distinct tags as stored (the keys of the notes.tags index). */
  tags: readonly string[];
  /** Scheduler day number (BR-010). */
  today: number;
  nowSeconds: number;
  /** Learn-ahead limit, seconds (config.collapseTime): is:due includes learning cards due by then. */
  collapseTime: number;
  /** Start of today's scheduler day, epoch seconds. */
  dayStartSeconds: number;
  /** Card ids answered since the start of the scheduler day `days − 1` days ago, per `rated:` days. */
  rated: ReadonlyMap<number, ReadonlySet<number>>;
}

const DAY = 86_400;
const prefix = (key: number): KeyRange => ({ lower: [key], upper: [key, []] });
const only = (key: KeyValue): KeyRange => ({ lower: key, upper: key });

/** The `rated:` day counts a query needs, so the caller can read the revlog first. */
export function ratedDays(node: SearchNode): number[] {
  switch (node.kind) {
    case 'rated':
      return [node.days];
    case 'and':
    case 'or':
      return [...new Set(node.children.flatMap(ratedDays))];
    case 'not':
      return ratedDays(node.child);
    default:
      return [];
  }
}

function compare(op: Comparison, a: number, b: number): boolean {
  switch (op) {
    case '<':
      return a < b;
    case '<=':
      return a <= b;
    case '>':
      return a > b;
    case '>=':
      return a >= b;
    case '=':
      return a === b;
    case '!=':
      return a !== b;
  }
}

/** Key ranges of `[queue, due]` for `due op value` on each queue. */
function dueRanges(queues: readonly number[], op: Comparison, value: number): KeyRange[] {
  return queues.map((q): KeyRange => {
    switch (op) {
      case '<':
        return { lower: [q, -Infinity], upper: [q, value], upperOpen: true };
      case '<=':
        return { lower: [q, -Infinity], upper: [q, value] };
      case '>':
        return { lower: [q, value], upper: [q, Infinity], lowerOpen: true };
      case '>=':
        return { lower: [q, value], upper: [q, Infinity] };
      case '=':
        return only([q, value]);
      case '!=':
        return prefix(q);
    }
  });
}

function isState(state: CardState, c: SearchCatalog): Compiled {
  const queues = (qs: number[], exact: boolean): IndexAccess => ({
    condition: 'is',
    store: 'cards',
    index: 'queueDue',
    ranges: qs.map(prefix),
    exact,
  });
  switch (state) {
    case 'new':
      return { kind: 'card', test: (card) => card.type === 0, index: queues([0, -1, -2, -3], false) };
    case 'learn':
      return { kind: 'card', test: (card) => card.queue === 1 || card.queue === 3, index: queues([1, 3], true) };
    case 'review':
      return {
        kind: 'card',
        test: (card) => card.type === 2 || card.type === 3,
        index: queues([1, 2, 3, -1, -2, -3], false),
      };
    case 'suspended':
      return { kind: 'card', test: (card) => card.queue === -1, index: queues([-1], true) };
    case 'buried':
      return { kind: 'card', test: (card) => card.queue === -2 || card.queue === -3, index: queues([-2, -3], true) };
    case 'due': {
      const cutoff = c.nowSeconds + c.collapseTime;
      return {
        kind: 'card',
        test: (card) =>
          ((card.queue === 2 || card.queue === 3) && card.due <= c.today) || (card.queue === 1 && card.due <= cutoff),
        index: {
          condition: 'is',
          store: 'cards',
          index: 'queueDue',
          ranges: [...dueRanges([1], '<=', cutoff), ...dueRanges([2, 3], '<=', c.today)],
          exact: true,
        },
      };
    }
  }
}

/** A name matches the pattern itself or below a matching parent (`a` matches `a::b`). */
function hierarchical(pattern: string): (name: string) => boolean {
  const match = matcher(pattern, 'whole');
  return (name) => {
    if (match(name)) return true;
    for (let at = name.indexOf('::'); at > 0; at = name.indexOf('::', at + 2)) {
      if (match(name.slice(0, at))) return true;
    }
    return false;
  };
}

function compileNode(node: SearchNode, c: SearchCatalog): Compiled {
  switch (node.kind) {
    case 'all':
      return { kind: 'all' };
    case 'and':
    case 'or':
      return { kind: node.kind, children: node.children.map((child) => compileNode(child, c)) };
    case 'not':
      return { kind: 'not', child: compileNode(node.child, c) };
    case 'text': {
      const match = matcher(node.pattern, 'contains');
      return { kind: 'note', test: (note) => match(note.searchText) };
    }
    case 'field': {
      const nameMatch = matcher(node.field, 'whole');
      const valueMatch = matcher(node.pattern, 'whole');
      const ords = new Map(
        c.notetypes.map((nt) => [nt.id, nt.flds.filter((f) => nameMatch(f.name)).map((f) => f.ord)] as const),
      );
      return {
        kind: 'note',
        test: (note) => {
          const wanted = ords.get(note.mid);
          if (!wanted || wanted.length === 0) return false;
          const fields = note.searchText.split('\u001f');
          return wanted.some((ord) => valueMatch(fields[ord] ?? ''));
        },
      };
    }
    case 'deck': {
      const match = hierarchical(node.pattern);
      const ids = new Set(c.decks.filter((d) => match(d.name)).map((d) => d.id));
      const filtered = c.decks.filter((d) => d.dyn === 1 && !ids.has(d.id)).map((d) => d.id);
      return {
        kind: 'card',
        test: (card) => ids.has(card.did) || (card.odid !== 0 && ids.has(card.odid)),
        index: {
          condition: 'deck',
          store: 'cards',
          index: 'sched',
          ranges: [...ids, ...(ids.size > 0 ? filtered : [])].map(prefix),
          exact: false,
        },
      };
    }
    case 'tag': {
      const match = hierarchical(node.pattern);
      const tags = c.tags.filter((t) => match(t));
      const set = new Set(tags);
      return {
        kind: 'note',
        test: (note) => note.tags.some((t) => set.has(t)),
        index: { condition: 'tag', store: 'notes', index: 'tags', ranges: tags.map(only), exact: true },
      };
    }
    case 'note': {
      const match = matcher(node.pattern, 'whole');
      const mids = c.notetypes.filter((nt) => match(nt.name)).map((nt) => nt.id);
      const set = new Set(mids);
      return {
        kind: 'note',
        test: (note) => set.has(note.mid),
        index: { condition: 'note', store: 'notes', index: 'mid', ranges: mids.map(only), exact: true },
      };
    }
    case 'card': {
      if (/^\d+$/.test(node.pattern)) {
        const ord = Number(node.pattern) - 1;
        return { kind: 'card', test: (card) => card.ord === ord };
      }
      const match = matcher(node.pattern, 'whole');
      const allOrds = new Set<number>();
      const pairs = new Set<string>();
      for (const nt of c.notetypes) {
        for (const t of nt.tmpls) {
          if (!match(t.name)) continue;
          if (nt.type === 1) allOrds.add(nt.id);
          else pairs.add(`${String(nt.id)}:${String(t.ord)}`);
        }
      }
      return {
        kind: 'both',
        test: (card, note) => allOrds.has(note.mid) || pairs.has(`${String(note.mid)}:${String(card.ord)}`),
      };
    }
    case 'is':
      return isState(node.state, c);
    case 'flag': {
      const { flag } = node;
      return {
        kind: 'card',
        test: (card) => (card.flags & 7) === flag,
        index: { condition: 'flag', store: 'cards', index: 'flags', ranges: [only(flag), { lower: 8 }], exact: false },
      };
    }
    case 'prop': {
      const { op, value } = node;
      switch (node.prop) {
        case 'due':
          return {
            kind: 'card',
            test: (card) => (card.queue === 2 || card.queue === 3) && compare(op, card.due - c.today, value),
            index: {
              condition: 'prop',
              store: 'cards',
              index: 'queueDue',
              ranges: dueRanges([2, 3], op, c.today + value),
              exact: op !== '!=',
            },
          };
        case 'ease':
          return { kind: 'card', test: (card) => card.type !== 0 && compare(op, card.factor / 1000, value) };
        case 'ivl':
          return { kind: 'card', test: (card) => compare(op, card.ivl, value) };
        case 'reps':
          return { kind: 'card', test: (card) => compare(op, card.reps, value) };
        case 'lapses':
          return { kind: 'card', test: (card) => compare(op, card.lapses, value) };
      }
      break;
    }
    case 'added': {
      const cutoffMs = (c.dayStartSeconds + DAY - node.days * DAY) * 1000;
      return { kind: 'card', test: (card) => card.id >= cutoffMs };
    }
    case 'rated': {
      const cids = c.rated.get(node.days) ?? new Set<number>();
      return { kind: 'card', test: (card) => cids.has(card.id) };
    }
    case 'nid': {
      const ids = new Set(node.ids);
      return {
        kind: 'note',
        test: (note) => ids.has(note.id),
        index: { condition: 'nid', store: 'notes', index: 'primary', ranges: [...ids].map(only), exact: true },
      };
    }
    case 'cid': {
      const ids = new Set(node.ids);
      return {
        kind: 'card',
        test: (card) => ids.has(card.id),
        index: { condition: 'cid', store: 'cards', index: 'primary', ranges: [...ids].map(only), exact: true },
      };
    }
  }
}

/** Compiles a parsed query for evaluation and planning. */
export function compileSearch(node: SearchNode, catalog: SearchCatalog): Compiled {
  return compileNode(node, catalog);
}

export { normalize };
