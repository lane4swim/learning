// Training loop of the FSRS optimiser (FR-087): initial-stability pretraining from the first
// ratings, then Adam over all 21 parameters with mini-batches of cards, a cosine learning-rate
// schedule and clamping to the FSRS-6 bounds after every step. Deterministic for a seed; one
// call of step() trains one batch, so the worker can report progress and cancel between batches.
import { clampParams, lossAndGradient, PARAM_COUNT } from './model';
import type { TrainingItem } from './trainingSet';

export interface OptimizerOptions {
  seed: number;
  /** Passes over the training set (default 5). */
  epochs?: number;
  /** Predicted reviews per batch, at least (default 512). */
  batchSize?: number;
  /** Peak learning rate (default 0.01). */
  learningRate?: number;
}

export interface Optimizer {
  /** Trains one batch; true when training is finished. */
  step(): boolean;
  readonly done: boolean;
  readonly stepsDone: number;
  readonly totalSteps: number;
  params(): number[];
}

/** mulberry32: a small seeded generator returning [0, 1). */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b_79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000;
  };
}

function predicted(item: TrainingItem): number {
  let n = 0;
  for (let i = 1; i < item.deltas.length; i += 1) if ((item.deltas[i] ?? 0) >= 1) n += 1;
  return n;
}

function batches(items: readonly TrainingItem[], size: number): TrainingItem[][] {
  const out: TrainingItem[][] = [];
  let current: TrainingItem[] = [];
  let reviews = 0;
  for (const item of items) {
    const n = predicted(item);
    if (n === 0) continue;
    current.push(item);
    reviews += n;
    if (reviews >= size) {
      out.push(current);
      current = [];
      reviews = 0;
    }
  }
  if (current.length > 0) out.push(current);
  return out;
}

const MIN_PRETRAIN = 30;

/**
 * Fits w0…w3 (initial stability per first rating) to the second answers of each card: the S that
 * minimises the log loss of R(t, S) under the current decay, by golden-section search on log S.
 * Ratings with fewer than MIN_PRETRAIN samples keep their value; the result is made monotonic.
 */
export function pretrainInitialStability(set: readonly TrainingItem[], w: readonly number[]): number[] {
  const decay = -(w[20] ?? 0.1542);
  const factor = 0.9 ** (1 / decay) - 1;
  const samples: Array<Array<[number, boolean]>> = [[], [], [], []];
  for (const item of set) {
    const first = item.ratings[0];
    const t = item.deltas[1];
    const second = item.ratings[1];
    if (first === undefined || t === undefined || second === undefined || t < 1) continue;
    samples[first - 1]?.push([t, second > 1]);
  }
  const next = [...w];
  samples.forEach((list, g) => {
    if (list.length < MIN_PRETRAIN) return;
    const loss = (logS: number) => {
      const s = Math.exp(logS);
      let sum = 0;
      for (const [t, y] of list) {
        const r = Math.min(1 - 1e-7, Math.max(1e-7, (1 + (factor * t) / s) ** decay));
        sum -= y ? Math.log(r) : Math.log(1 - r);
      }
      return sum;
    };
    let lo = Math.log(0.1);
    let hi = Math.log(100);
    const ratio = (Math.sqrt(5) - 1) / 2;
    for (let i = 0; i < 60; i += 1) {
      const a = hi - ratio * (hi - lo);
      const b = lo + ratio * (hi - lo);
      if (loss(a) < loss(b)) hi = b;
      else lo = a;
    }
    next[g] = Math.exp((lo + hi) / 2);
  });
  for (let g = 1; g < 4; g += 1) next[g] = Math.max(next[g] ?? 0, next[g - 1] ?? 0);
  return clampParams(next);
}

export function createOptimizer(
  set: readonly TrainingItem[],
  initial: readonly number[],
  options: OptimizerOptions,
): Optimizer {
  const epochs = options.epochs ?? 5;
  const size = options.batchSize ?? 512;
  const peak = options.learningRate ?? 0.01;
  const random = generator(options.seed);
  const beta1 = 0.9;
  const beta2 = 0.999;
  const epsilon = 1e-8;

  let w = clampParams(initial);
  const m = new Float64Array(PARAM_COUNT);
  const v = new Float64Array(PARAM_COUNT);
  const order = [...set];
  const perEpoch = batches(order, size).length;
  const totalSteps = perEpoch * epochs;
  let epochBatches: TrainingItem[][] = [];
  let stepsDone = 0;

  function shuffle(): void {
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j] as TrainingItem, order[i] as TrainingItem];
    }
    epochBatches = batches(order, size);
  }

  return {
    get done() {
      return stepsDone >= totalSteps;
    },
    get stepsDone() {
      return stepsDone;
    },
    totalSteps,
    params: () => [...w],
    step() {
      if (stepsDone >= totalSteps) return true;
      if (stepsDone % perEpoch === 0) shuffle();
      const batch = epochBatches[stepsDone % perEpoch] ?? [];
      const { count, grad } = lossAndGradient(w, batch);
      const rate = (peak * (1 + Math.cos((Math.PI * stepsDone) / totalSteps))) / 2;
      stepsDone += 1;
      if (count > 0) {
        const next = [...w];
        for (let i = 0; i < PARAM_COUNT; i += 1) {
          const g = (grad[i] ?? 0) / count;
          m[i] = beta1 * (m[i] ?? 0) + (1 - beta1) * g;
          v[i] = beta2 * (v[i] ?? 0) + (1 - beta2) * g * g;
          const mHat = (m[i] ?? 0) / (1 - beta1 ** stepsDone);
          const vHat = (v[i] ?? 0) / (1 - beta2 ** stepsDone);
          next[i] = (next[i] ?? 0) - (rate * mHat) / (Math.sqrt(vHat) + epsilon);
        }
        w = clampParams(next);
      }
      return stepsDone >= totalSteps;
    },
  };
}
