// Search AST (FR-097, BR-070 step 1). Patterns keep `\*`, `\_` and `\\` escaped; every other
// escape and all quotes are resolved by the parser. `*` and `_` are wildcards.

export type Comparison = '<' | '<=' | '>' | '>=' | '=' | '!=';
export type CardState = 'new' | 'learn' | 'review' | 'due' | 'suspended' | 'buried';
export type CardProp = 'ivl' | 'due' | 'reps' | 'lapses' | 'ease';

export type SearchNode =
  | { kind: 'all' }
  | { kind: 'and'; children: SearchNode[] }
  | { kind: 'or'; children: SearchNode[] }
  | { kind: 'not'; child: SearchNode }
  | { kind: 'text'; pattern: string }
  | { kind: 'field'; field: string; pattern: string }
  | { kind: 'deck'; pattern: string }
  | { kind: 'tag'; pattern: string }
  | { kind: 'note'; pattern: string }
  | { kind: 'card'; pattern: string }
  | { kind: 'is'; state: CardState }
  | { kind: 'flag'; flag: number }
  | { kind: 'prop'; prop: CardProp; op: Comparison; value: number }
  | { kind: 'added'; days: number }
  | { kind: 'rated'; days: number }
  | { kind: 'nid'; ids: number[] }
  | { kind: 'cid'; ids: number[] };
