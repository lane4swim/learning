// FSRS-6 forward pass of the optimiser (FR-087): the memory-state formulas of ts-fsrs 5.4.2
// (FSRSAlgorithm.next_state with short-term scheduling) on dual numbers, so one pass gives the
// log loss and its gradient over all 21 parameters (forward-mode differentiation). Pure.
import type { TrainingItem } from './trainingSet';

export const PARAM_COUNT = 21;
const S_MIN = 1e-3;
const S_MAX = 36_500;
const R_EPS = 1e-7;

/** FSRS-6 parameter bounds (ts-fsrs CLAMP_PARAMETERS with short-term scheduling). */
export const PARAM_BOUNDS: ReadonlyArray<readonly [number, number]> = [
  [S_MIN, 100],
  [S_MIN, 100],
  [S_MIN, 100],
  [S_MIN, 100],
  [1, 10],
  [1e-3, 4],
  [1e-3, 4],
  [1e-3, 0.75],
  [0, 4.5],
  [0, 0.8],
  [1e-3, 3.5],
  [1e-3, 5],
  [1e-3, 0.25],
  [1e-3, 0.9],
  [0, 4],
  [0, 1],
  [1, 6],
  [0, 2],
  [0, 2],
  [0.01, 0.8],
  [0.1, 0.8],
];

export function clampParams(w: readonly number[]): number[] {
  return PARAM_BOUNDS.map(([lo, hi], i) => Math.min(hi, Math.max(lo, w[i] ?? lo)));
}

/** A dual number: value and gradient over the parameters (null for a constant). */
interface Dual {
  v: number;
  g: Float64Array | null;
}

const constant = (v: number): Dual => ({ v, g: null });

function combine(v: number, a: Dual, ka: number, b?: Dual, kb = 0): Dual {
  const ag = a.g;
  const bg = b?.g ?? null;
  if (!ag && !bg) return { v, g: null };
  const g = new Float64Array(PARAM_COUNT);
  if (ag && bg) for (let i = 0; i < PARAM_COUNT; i += 1) g[i] = ka * (ag[i] ?? 0) + kb * (bg[i] ?? 0);
  else if (ag) for (let i = 0; i < PARAM_COUNT; i += 1) g[i] = ka * (ag[i] ?? 0);
  else if (bg) for (let i = 0; i < PARAM_COUNT; i += 1) g[i] = kb * (bg[i] ?? 0);
  return { v, g };
}

const add = (a: Dual, b: Dual): Dual => combine(a.v + b.v, a, 1, b, 1);
const sub = (a: Dual, b: Dual): Dual => combine(a.v - b.v, a, 1, b, -1);
const mul = (a: Dual, b: Dual): Dual => combine(a.v * b.v, a, b.v, b, a.v);
const div = (a: Dual, b: Dual): Dual => combine(a.v / b.v, a, 1 / b.v, b, -a.v / (b.v * b.v));
const scale = (a: Dual, k: number): Dual => combine(a.v * k, a, k);
const shift = (a: Dual, k: number): Dual => combine(a.v + k, a, 1);
function exp(a: Dual): Dual {
  const v = Math.exp(a.v);
  return combine(v, a, v);
}
const log = (a: Dual): Dual => combine(Math.log(a.v), a, 1 / a.v);
/** a^b for a > 0. */
function pow(a: Dual, b: Dual): Dual {
  const v = a.v ** b.v;
  return combine(v, a, b.v * a.v ** (b.v - 1), b, v * Math.log(a.v));
}
const atLeast = (a: Dual, lo: number): Dual => (a.v < lo ? constant(lo) : a);
const atMost = (a: Dual, hi: number): Dual => (a.v > hi ? constant(hi) : a);
const clamp = (a: Dual, lo: number, hi: number): Dual => atMost(atLeast(a, lo), hi);
const minOf = (a: Dual, b: Dual): Dual => (b.v < a.v ? b : a);
const maxOf = (a: Dual, b: Dual): Dual => (b.v > a.v ? b : a);

/** The parameters and the terms that depend on them alone, computed once per pass. */
interface Model {
  w: Dual[];
  decay: Dual;
  factor: Dual;
  /** D0(G) for G = 1…4 (before clamping). */
  initD: Dual[];
  expW8: Dual;
  negW9: Dual;
  negW12: Dual;
  negW19: Dual;
  /** e^(w17 · w18): the same-day floor of the post-lapse stability. */
  lapseFloor: Dual;
  /** e^(w17 · (G − 3 + w18)) for G = 1…4. */
  shortTerm: Dual[];
}

function prepare(values: readonly number[], track: boolean): Model {
  const w = Array.from({ length: PARAM_COUNT }, (_, i): Dual => {
    const v = values[i] ?? 0;
    if (!track) return constant(v);
    const g = new Float64Array(PARAM_COUNT);
    g[i] = 1;
    return { v, g };
  });
  const p = (i: number): Dual => w[i] ?? constant(0);
  const decay = scale(p(20), -1);
  const initDifficulty = (g: number): Dual => shift(sub(p(4), exp(scale(p(5), g - 1))), 1);
  return {
    w,
    decay,
    // factor = 0.9^(1/decay) − 1
    factor: shift(exp(div(constant(Math.log(0.9)), decay)), -1),
    initD: [1, 2, 3, 4].map(initDifficulty),
    expW8: exp(p(8)),
    negW9: scale(p(9), -1),
    negW12: scale(p(12), -1),
    negW19: scale(p(19), -1),
    lapseFloor: exp(mul(p(17), p(18))),
    shortTerm: [1, 2, 3, 4].map((g) => exp(mul(p(17), shift(p(18), g - 3)))),
  };
}

const p = (m: Model, i: number): Dual => m.w[i] ?? constant(0);
const pick = (list: readonly Dual[], g: number): Dual => list[g - 1] ?? constant(0);

/** R(t, S) = (1 + factor · t / S)^decay with decay = −w20 and factor = 0.9^(1/decay) − 1. */
function retrievability(m: Model, t: number, s: Dual): Dual {
  return pow(shift(div(scale(m.factor, t), s), 1), m.decay);
}

interface State {
  s: Dual;
  d: Dual;
}

function firstState(m: Model, g: number): State {
  return { s: maxOf(p(m, g - 1), constant(0.1)), d: clamp(pick(m.initD, g), 1, 10) };
}

function nextState(m: Model, state: State, t: number, g: number, r: Dual): State {
  const { s, d } = state;
  let next: Dual;
  if (t === 0) {
    // Short-term: S · S^(−w19) · e^(w17 · (G − 3 + w18)), at least ×1 for Hard and better.
    let sinc = mul(pow(s, m.negW19), pick(m.shortTerm, g));
    if (g >= 2) sinc = maxOf(sinc, constant(1));
    next = clamp(mul(s, sinc), S_MIN, S_MAX);
  } else if (g === 1) {
    const forget = clamp(
      mul(
        mul(mul(p(m, 11), pow(d, m.negW12)), shift(pow(shift(s, 1), p(m, 13)), -1)),
        exp(mul(shift(scale(r, -1), 1), p(m, 14))),
      ),
      S_MIN,
      S_MAX,
    );
    next = minOf(atLeast(div(s, m.lapseFloor), S_MIN), forget);
  } else {
    let growth = mul(
      mul(mul(m.expW8, shift(scale(d, -1), 11)), pow(s, m.negW9)),
      shift(exp(mul(shift(scale(r, -1), 1), p(m, 10))), -1),
    );
    if (g === 2) growth = mul(growth, p(m, 15));
    if (g === 4) growth = mul(growth, p(m, 16));
    next = clamp(mul(s, shift(growth, 1)), S_MIN, S_MAX);
  }
  // Linear damping, then mean reversion to D0(4).
  const delta = scale(p(m, 6), -(g - 3));
  const damped = add(d, scale(mul(delta, shift(scale(d, -1), 10)), 1 / 9));
  const w7 = p(m, 7);
  const reverted = add(mul(w7, pick(m.initD, 4)), mul(shift(scale(w7, -1), 1), damped));
  return { s: next, d: clamp(reverted, 1, 10) };
}

function run(
  m: Model,
  item: TrainingItem,
  onReview: ((r: Dual, recalled: boolean) => void) | null,
  onState: ((state: State) => void) | null,
): void {
  let state: State | null = null;
  item.ratings.forEach((g, i) => {
    const t = item.deltas[i] ?? 0;
    if (state === null) {
      state = firstState(m, g);
    } else {
      const r = retrievability(m, t, state.s);
      if (t >= 1 && onReview) onReview(r, g > 1);
      state = nextState(m, state, t, g, r);
    }
    onState?.(state);
  });
}

/** The memory state after each answer (values only), for checks against ts-fsrs. */
export function forwardStates(w: readonly number[], item: TrainingItem): Array<{ s: number; d: number }> {
  const states: Array<{ s: number; d: number }> = [];
  run(prepare(w, false), item, null, (state) => states.push({ s: state.s.v, d: state.d.v }));
  return states;
}

export interface LossGradient {
  /** Summed binary cross-entropy of the predicted reviews. */
  loss: number;
  /** Number of predicted reviews. */
  count: number;
  /** Gradient of the summed loss. */
  grad: number[];
}

export function lossAndGradient(w: readonly number[], items: readonly TrainingItem[]): LossGradient {
  const params = prepare(w, true);
  const grad = new Float64Array(PARAM_COUNT);
  let loss = 0;
  let count = 0;
  for (const item of items) {
    run(
      params,
      item,
      (r, recalled) => {
        const q = clamp(r, R_EPS, 1 - R_EPS);
        const term = recalled ? log(q) : log(shift(scale(q, -1), 1));
        loss -= term.v;
        count += 1;
        if (term.g) for (let i = 0; i < PARAM_COUNT; i += 1) grad[i] = (grad[i] ?? 0) - (term.g[i] ?? 0);
      },
      null,
    );
  }
  return { loss, count, grad: [...grad] };
}

/** Mean log loss of the predicted reviews (0 when there are none). */
export function logLoss(w: readonly number[], items: readonly TrainingItem[]): number {
  const params = prepare(w, false);
  let loss = 0;
  let count = 0;
  for (const item of items) {
    run(
      params,
      item,
      (r, recalled) => {
        const q = Math.min(1 - R_EPS, Math.max(R_EPS, r.v));
        loss -= recalled ? Math.log(q) : Math.log(1 - q);
        count += 1;
      },
      null,
    );
  }
  return count === 0 ? 0 : loss / count;
}
