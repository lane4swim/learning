// Interval fuzz (BR-034, FR-088): deterministic per (card id, reps), never Math.random().

/** Fuzz applies to intervals of at least 2.5 days. */
const MIN_FUZZ_IVL = 2.5;

/** Half-width of the fuzz range in days: ±15 % below 7 d, ±10 % up to 20 d, ±5 % above; at least 1 day. */
export function fuzzDelta(ivl: number): number {
  if (ivl < MIN_FUZZ_IVL) return 0;
  const share = ivl < 7 ? 0.15 : ivl <= 20 ? 0.1 : 0.05;
  return Math.max(1, ivl * share);
}

/**
 * Moves `ivl` inside [ivl − delta, ivl + delta] by r ∈ [0, 1) (r = 0.5 keeps it), rounds, and
 * keeps the result in [minimum, maxIvl]; maxIvl wins over minimum.
 */
export function fuzzInterval(ivl: number, r: number, minimum: number, maxIvl: number): number {
  const fuzzed = Math.round(ivl + (2 * r - 1) * fuzzDelta(ivl));
  return Math.min(Math.max(fuzzed, minimum), maxIvl);
}

/** 32-bit mix (murmur3 finaliser). */
function mix(value: number): number {
  let h = value >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85eb_ca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2_ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A value in [0, 1) that depends only on the card id and its reps (BR-034). */
export function fuzzRandom(cardId: number, reps: number): number {
  const low = cardId % 0x1_0000_0000;
  const high = Math.floor(cardId / 0x1_0000_0000);
  const h = mix(mix(mix(low) ^ high) ^ Math.imul(reps + 1, 0x9e37_79b9));
  return h / 0x1_0000_0000;
}
