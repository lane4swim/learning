// FR-006: ids are millisecond timestamps, unique per store; on a collision the next free value.
// Pure: the caller passes the time and the store's highest existing id.

/**
 * Returns `count` new ids for a store whose highest id is `lastId`: the first is `nowMs`, or
 * `lastId + 1` if that is not free, and the rest follow one by one, so ids are strictly increasing.
 */
export function nextIds(nowMs: number, lastId: number | undefined, count = 1): number[] {
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) throw new RangeError('nowMs must be a non-negative integer');
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count must be a non-negative integer');
  const first = lastId === undefined || lastId < nowMs ? nowMs : lastId + 1;
  return Array.from({ length: count }, (_, i) => first + i);
}

/** `mod` values are epoch seconds (FR-004, Anki semantics). */
export function modSeconds(nowMs: number): number {
  return Math.floor(nowMs / 1000);
}
