// Seeded pseudo-random numbers for the dataset generators: every value is a pure function of the
// seed and a path of labels and indexes, so records can be generated in any order (one record at
// a time, in key order) and the output stays byte-identical per seed.

/** 32-bit FNV-1a over the UTF-16 code units of `text`, continued from `hash`. */
function fnv(text: string, hash = 0x811c9dc5): number {
  let h = hash;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** Mulberry32: a small, fast generator with 32 bits of state. Returns numbers in [0, 1). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A generator for one record: seeded from the dataset seed and the record's path. */
export function rngFor(seed: number, ...path: Array<string | number>): Random {
  return new Random(mulberry32(fnv(path.join('/'), fnv(String(seed)))));
}

export class Random {
  constructor(private readonly next: () => number) {}

  /** A number in [0, 1). */
  float(): number {
    return this.next();
  }

  /** An integer in [min, max]. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  pick<T>(items: readonly T[]): T {
    const item = items[Math.floor(this.next() * items.length)];
    if (item === undefined) throw new RangeError('pick from an empty list');
    return item;
  }

  /** An index of `weights`, chosen in proportion to the weights. */
  weighted(weights: readonly number[]): number {
    const total = weights.reduce((a, b) => a + b, 0);
    let at = this.next() * total;
    for (let i = 0; i < weights.length; i += 1) {
      at -= weights[i] ?? 0;
      if (at < 0) return i;
    }
    return weights.length - 1;
  }
}
