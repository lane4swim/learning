// Shared by the bench page and the perf spec (no browser APIs here).

export interface Timing {
  name: string;
  runs: number[];
  p50: number;
  p95: number;
  result: number;
}

/** TC-054 queries: index-backed (budget 500 ms) and free text (1.5 s), first page of 200. */
export const INDEX_QUERIES = [
  'deck:Languages',
  'deck:Science::Biology',
  'tag:verb',
  'note:Basic*',
  'is:due',
  'is:suspended',
  'flag:1',
  'prop:due<=0',
];
export const TEXT_QUERIES = ['ba', 'st*n', '"a b"', 'ba deck:Science'];
/** Worst case: a term in no note, so the first page needs a scan of every note. */
export const FULL_SCAN_QUERY = 'zzqx';
