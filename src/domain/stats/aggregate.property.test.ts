// TC-055: after random answer / undo / delete sequences the incrementally maintained aggregates
// equal a recomputation from the revlog (BR-071, AC-IU-035-1; plan IU-035). Own seeded generator.
import { describe, expect, it } from 'vitest';
import type { DailyStats, RevlogEntry } from '../model/types';
import { applyAnswer, invertAnswer, recompute, type AnswerFact } from './aggregate';

function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const key = (day: number, did: number) => `${String(day)}/${String(did)}`;

interface SimCard {
  id: number;
  did: number;
  isNew: boolean;
  ivl: number;
}

function run(seed: number): void {
  const random = generator(seed);
  const int = (n: number) => Math.floor(random() * n);
  const stats = new Map<string, DailyStats>();
  const revlog: RevlogEntry[] = [];
  const cards: SimCard[] = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, did: 1 + (i % 3), isNew: true, ivl: 0 }));
  const live = new Set(cards.map((c) => c.id));
  const undo: Array<{ fact: AnswerFact; entry: RevlogEntry; card: SimCard; before: SimCard }> = [];
  let clock = 0;
  const DAY_MS = 1000;
  const dayOf = (ms: number) => Math.floor(ms / DAY_MS);

  const apply = (fact: AnswerFact) => {
    const k = key(fact.day, fact.did);
    stats.set(k, applyAnswer(stats.get(k), fact));
  };
  const invert = (fact: AnswerFact) => {
    const k = key(fact.day, fact.did);
    const current = stats.get(k);
    if (!current) throw new Error('missing record');
    const next = invertAnswer(current, fact);
    if (next) stats.set(k, next);
    else stats.delete(k);
  };

  for (let step = 0; step < 400; step += 1) {
    clock += 1 + int(300);
    const action = random();
    if (action < 0.7) {
      const candidates = cards.filter((c) => live.has(c.id));
      const card = candidates[int(candidates.length)];
      if (!card) continue;
      const before = { ...card };
      const manual = random() < 0.05;
      const ease = manual ? 0 : ((1 + int(4)) as 1 | 2 | 3 | 4);
      const type: RevlogEntry['type'] = manual ? 4 : card.isNew ? 0 : random() < 0.1 ? 3 : ease === 1 ? 2 : 1;
      const entry: RevlogEntry = {
        id: clock,
        cid: card.id,
        ease: ease,
        ivl: manual ? 0 : ease === 1 ? -600 : Math.max(1, card.ivl * 2 + int(5)),
        lastIvl: card.ivl,
        factor: 2500,
        time: int(20_000),
        type,
      };
      const fact: AnswerFact = { day: dayOf(clock), did: card.did, entry, introduced: card.isNew && !manual };
      apply(fact);
      revlog.push(entry);
      if (manual) {
        card.isNew = true; // reset to new
        card.ivl = 0;
      } else {
        card.isNew = false;
        card.ivl = Math.max(0, entry.ivl);
      }
      undo.push({ fact, entry, card, before });
    } else if (action < 0.9) {
      const last = undo.pop();
      if (!last || !live.has(last.card.id)) continue;
      invert(last.fact);
      revlog.splice(revlog.indexOf(last.entry), 1);
      Object.assign(last.card, last.before);
    } else {
      // delete a card together with its revlog rows
      const candidates = cards.filter((c) => live.has(c.id));
      const card = candidates[int(candidates.length)];
      if (!card) continue;
      for (const item of undo.filter((u) => u.card.id === card.id)) invert(item.fact);
      for (let i = revlog.length - 1; i >= 0; i -= 1) if (revlog[i]?.cid === card.id) revlog.splice(i, 1);
      live.delete(card.id);
    }

    const sorted = [...stats.values()].sort((a, b) => a.day - b.day || a.did - b.did);
    const deckOf = (cid: number) => cards.find((c) => c.id === cid && live.has(cid))?.did;
    expect(sorted, `seed ${String(seed)}, step ${String(step)}`).toEqual(recompute(revlog, deckOf, dayOf));
  }
}

describe('TC-055 aggregates equal a recomputation (property test)', () => {
  it.each(Array.from({ length: 25 }, (_, i) => 1000 + i))('seed %i', (seed) => {
    run(seed);
  });
});
