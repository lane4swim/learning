// DS-04 synthetic review histories (D-26): a seeded simulator that answers cards with outcomes
// drawn from the forgetting curve of known FSRS parameters. Pure and deterministic: the same
// profile gives byte-identical output. The design is described in tools/gen-ds04/README.md.
import { FSRSAlgorithm, generatorParameters, default_w, Rating as FsrsRating, type Grade } from 'ts-fsrs';
import type { Card, RevlogEntry } from '../../model/types';
import { GRADES } from './model';

/** Bump when the output for an unchanged profile changes. */
export const GENERATOR_VERSION = 1;

export interface Ds04Profile {
  name: string;
  seed: number;
  /** The "true" FSRS-6 parameters the learner follows. */
  w: readonly number[];
  days: number;
  newPerDay: number;
  desiredRetention: number;
  /** Probabilities of Again, Hard, Good, Easy on the first answer of a new card. */
  first: readonly [number, number, number, number];
  /** Probabilities of Hard and Easy after a successful recall (Good otherwise). */
  hard: number;
  easy: number;
}

const scaled = (factor: number): number[] => default_w.map((v, i) => (i < 4 ? +(v * factor).toFixed(4) : v));

export const PROFILES: readonly Ds04Profile[] = [
  {
    name: 'default',
    seed: 20_261_217,
    w: [...default_w],
    days: 180,
    newPerDay: 15,
    desiredRetention: 0.9,
    first: [0.25, 0.1, 0.55, 0.1],
    hard: 0.12,
    easy: 0.08,
  },
  {
    name: 'forgetful',
    seed: 4_242,
    w: scaled(0.5),
    days: 150,
    newPerDay: 20,
    desiredRetention: 0.85,
    first: [0.4, 0.15, 0.4, 0.05],
    hard: 0.2,
    easy: 0.03,
  },
  {
    name: 'strong',
    seed: 777,
    w: scaled(2),
    days: 200,
    newPerDay: 15,
    desiredRetention: 0.92,
    first: [0.1, 0.05, 0.6, 0.25],
    hard: 0.05,
    easy: 0.2,
  },
];

export interface Ds04History {
  cards: Card[];
  revlog: RevlogEntry[];
}

/** First answer time of the simulation, epoch ms (2024-01-01T08:00:00Z). */
const BASE_MS = 1_704_096_000_000;
const DAY_MS = 86_400_000;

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

const grade = (n: number): Grade => GRADES[n - 1] ?? FsrsRating.Again;

function pick(random: number, weights: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i += 1) {
    sum += weights[i] ?? 0;
    if (random < sum) return i;
  }
  return weights.length - 1;
}

interface SimCard {
  card: Card;
  s: number;
  d: number;
  lastDay: number;
  dueDay: number;
  /** 0 learning, 1 review, 2 relearning (revlog type of the next answer). */
  phase: 0 | 1 | 2;
}

export function simulateProfile(profile: Ds04Profile): Ds04History {
  const random = generator(profile.seed);
  const algorithm = new FSRSAlgorithm(
    generatorParameters({
      w: [...profile.w],
      request_retention: profile.desiredRetention,
      maximum_interval: 36_500,
      enable_fuzz: false,
      enable_short_term: true,
    }),
  );
  const sims: SimCard[] = [];
  const revlog: RevlogEntry[] = [];

  for (let day = 0; day < profile.days; day += 1) {
    let seq = 0;
    const at = (): number => BASE_MS + day * DAY_MS + (seq += 1) * 1000;
    const log = (sim: SimCard, ease: Grade, ivl: number, type: 0 | 1 | 2): void => {
      revlog.push({
        id: at(),
        cid: sim.card.id,
        ease,
        ivl,
        lastIvl: sim.card.ivl,
        factor: Math.round(((sim.d - 1) / 9 + 0.1) * 1000),
        time: 3000 + Math.floor(random() * 12_000),
        type,
      });
    };
    const schedule = (sim: SimCard, ease: Grade): void => {
      const type = sim.phase;
      if (ease === FsrsRating.Again) {
        sim.dueDay = day + 1;
        sim.phase = sim.phase === 0 ? 0 : 2;
        if (type === 1) sim.card.lapses += 1;
        log(sim, ease, 1, type);
        sim.card.ivl = 1;
      } else {
        const ivl = algorithm.next_interval(sim.s, 0);
        sim.dueDay = day + ivl;
        sim.phase = 1;
        log(sim, ease, ivl, type);
        sim.card.ivl = ivl;
      }
      sim.card.reps += 1;
      sim.lastDay = day;
    };

    for (const sim of sims) {
      if (sim.dueDay > day) continue;
      const r = algorithm.forgetting_curve(day - sim.lastDay, sim.s);
      const recalled = random() < r;
      const ease = recalled
        ? grade(2 + pick(random(), [profile.hard, 1 - profile.hard - profile.easy, profile.easy]))
        : FsrsRating.Again;
      const next = algorithm.next_state({ stability: sim.s, difficulty: sim.d }, day - sim.lastDay, ease);
      sim.s = next.stability;
      sim.d = next.difficulty;
      schedule(sim, ease);
    }

    for (let n = 0; n < profile.newPerDay; n += 1) {
      const id = BASE_MS + sims.length;
      const card: Card = {
        id,
        nid: id,
        did: 1,
        ord: 0,
        mod: 0,
        type: 0,
        queue: 0,
        due: sims.length + 1,
        ivl: 0,
        factor: 0,
        reps: 0,
        lapses: 0,
        left: 0,
        odue: 0,
        odid: 0,
        flags: 0,
      };
      const ease = grade(1 + pick(random(), profile.first));
      const state = algorithm.next_state(null, 0, ease);
      const sim: SimCard = { card, s: state.stability, d: state.difficulty, lastDay: day, dueDay: day, phase: 0 };
      sims.push(sim);
      schedule(sim, ease);
    }
  }

  revlog.sort((a, b) => a.id - b.id);
  const cards = sims.map(({ card, dueDay, phase }): Card => ({
    ...card,
    type: phase === 0 ? 1 : phase === 2 ? 3 : 2,
    queue: phase === 1 ? 2 : 3,
    due: dueDay,
    factor: 2500,
  }));
  return { cards, revlog };
}

/** JSON Lines: every card, then every revlog entry, in a fixed order. */
export function serializeHistory({ cards, revlog }: Ds04History): string {
  const lines = [...cards.map((c) => JSON.stringify({ card: c })), ...revlog.map((r) => JSON.stringify({ revlog: r }))];
  return `${lines.join('\n')}\n`;
}

/** FNV-1a 32-bit checksum of a string, as 8 hex digits. */
export function checksum(text: string): string {
  let hash = 0x811c_9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x0100_0193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export interface Ds04Summary {
  name: string;
  seed: number;
  cards: number;
  reviews: number;
  lapses: number;
  checksum: string;
}

export function summarize(profile: Ds04Profile, history: Ds04History): Ds04Summary {
  return {
    name: profile.name,
    seed: profile.seed,
    cards: history.cards.length,
    reviews: history.revlog.length,
    lapses: history.cards.reduce((sum, c) => sum + c.lapses, 0),
    checksum: checksum(serializeHistory(history)),
  };
}
