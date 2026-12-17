// TC-155: with FSRS on, learning and relearning steps follow BR-030; graduation uses the FSRS
// interval; factor keeps the last SM-2 ease (BR-039; plan IU-023).
import { describe, expect, it } from 'vitest';
import { card, CONFIG, ctx, NOW_S, preset, reviewCard, TODAY } from '../../../../tests/scenarios/sched/fixtures';
import { answer, type AnswerContext } from '../answer';

const fsrsCtx = (change: Partial<AnswerContext> = {}): AnswerContext =>
  ctx({ config: { ...CONFIG, fsrs: true }, ...change });
const sm2Ctx = (change: Partial<AnswerContext> = {}): AnswerContext => ctx(change);

describe('TC-155 FSRS and learning steps (BR-039, AC-IU-023-2)', () => {
  it('Again, Hard and Good on learning steps schedule exactly as SM-2 does', () => {
    const steps = [
      card(),
      card({ type: 1, queue: 1, due: NOW_S, reps: 1, left: 2002 }),
      card({ type: 1, queue: 1, due: NOW_S, reps: 1, left: 1001 }),
    ];
    for (const before of steps) {
      for (const rating of [1, 2] as const) {
        const fsrs = answer(before, rating, fsrsCtx()).card;
        const sm2 = answer(before, rating, sm2Ctx()).card;
        expect({ type: fsrs.type, queue: fsrs.queue, due: fsrs.due, left: fsrs.left }).toEqual({
          type: sm2.type,
          queue: sm2.queue,
          due: sm2.due,
          left: sm2.left,
        });
      }
    }
    const good = answer(card(), 3, fsrsCtx()).card;
    expect(good).toMatchObject({ type: 1, queue: 1, due: NOW_S + 600, left: 1001 });
  });

  it('a new card answered through its steps graduates with the FSRS interval, not new.ints', () => {
    let c = card();
    c = answer(c, 3, fsrsCtx()).card; // step 0 → step 1
    expect(c.type).toBe(1);
    const graduated = answer(c, 3, fsrsCtx()).card;
    expect(graduated.type).toBe(2);
    const s = graduated.fsrs?.s ?? 0;
    // I(S) at retention 0.9 equals S for FSRS-6; rounded and at least 1.
    expect(graduated.ivl).toBe(Math.max(1, Math.round(s)));
    expect(graduated.due).toBe(TODAY + graduated.ivl);
    expect(graduated.fsrs).toMatchObject({ dr: 0.9, lrt: NOW_S });
  });

  it('day steps still go to queue 3', () => {
    const p = preset({ new: { delays: [1440] } });
    expect(answer(card(), 1, fsrsCtx({ preset: p })).card).toMatchObject({ queue: 3, due: TODAY + 1 });
  });

  it('graduation from new sets the initial ease so that switching FSRS off works', () => {
    expect(answer(card(), 4, fsrsCtx()).card.factor).toBe(2500);
  });

  it('factor keeps the last SM-2 ease on review answers and lapses', () => {
    const before = reviewCard({ factor: 2100, fsrs: { s: 10, d: 5, dr: 0.9, lrt: NOW_S - 10 * 86_400 } });
    for (const rating of [1, 2, 3, 4] as const) {
      expect(answer(before, rating, fsrsCtx()).card.factor).toBe(2100);
    }
  });

  it('relearning steps follow BR-030 and graduation uses the FSRS interval', () => {
    const before = reviewCard({ fsrs: { s: 10, d: 5, dr: 0.9, lrt: NOW_S - 10 * 86_400 } });
    const lapsed = answer(before, 1, fsrsCtx()).card;
    expect(lapsed).toMatchObject({ type: 3, queue: 1, due: NOW_S + 600, left: 1001, lapses: 1 });
    const back = answer(lapsed, 3, fsrsCtx()).card;
    expect(back.type).toBe(2);
    expect(back.ivl).toBe(Math.max(1, Math.round(back.fsrs?.s ?? 0)));
  });

  it('a review card without a memory state gets one derived from its SM-2 fields', () => {
    const result = answer(reviewCard({ ivl: 20, factor: 2500 }), 3, fsrsCtx());
    expect(result.card.fsrs?.s).toBeGreaterThan(20);
    expect(result.card.fsrs?.d).toBeGreaterThanOrEqual(1);
    expect(result.card.fsrs?.d).toBeLessThanOrEqual(10);
  });

  it('FSRS intervals keep Hard < Good < Easy after fuzz', () => {
    for (const r of [0, 0.5, 0.999]) {
      const before = reviewCard({ fsrs: { s: 30, d: 5, dr: 0.9, lrt: NOW_S - 30 * 86_400 } });
      const options = fsrsCtx({ fuzz: () => r });
      const [hard, good, easy] = ([2, 3, 4] as const).map((rating) => answer(before, rating, options).card.ivl);
      expect(hard).toBeLessThan(good ?? 0);
      expect(good).toBeLessThan(easy ?? 0);
    }
  });

  it('FSRS intervals never exceed maxIvl (maxIvl wins over the ordering)', () => {
    const p = preset({ rev: { maxIvl: 40 } });
    for (const r of [0, 0.5, 0.999]) {
      const before = reviewCard({ fsrs: { s: 30, d: 5, dr: 0.9, lrt: NOW_S - 30 * 86_400 } });
      for (const rating of [1, 2, 3, 4] as const) {
        const { card } = answer(before, rating, fsrsCtx({ preset: p, fuzz: () => r }));
        expect(card.ivl).toBeLessThanOrEqual(40);
      }
    }
  });

  it('the leech rule applies with FSRS too', () => {
    const p = preset({ lapse: { leechAction: 0 } });
    const before = reviewCard({ lapses: 7, fsrs: { s: 10, d: 5, dr: 0.9, lrt: NOW_S - 10 * 86_400 } });
    const result = answer(before, 1, fsrsCtx({ preset: p }));
    expect(result.leech).toBe(true);
    expect(result.card.queue).toBe(-1);
  });

  it('revlog factor is the shifted difficulty, as Anki writes it (AS-009)', () => {
    const result = answer(card(), 3, fsrsCtx());
    const d = result.card.fsrs?.d ?? 0;
    expect(result.revlog.factor).toBe(Math.round(((d - 1) / 9 + 0.1) * 1000));
    expect(result.revlog).toMatchObject({ type: 0, ivl: -600, lastIvl: 0 });
  });

  it('with FSRS off nothing about the memory state changes', () => {
    const before = reviewCard({ fsrs: { s: 10, d: 5, dr: 0.9, lrt: 1 } });
    expect(answer(before, 3, sm2Ctx()).card.fsrs).toEqual(before.fsrs);
  });

  it('nextIntervals uses FSRS when it is on', async () => {
    const { nextIntervals } = await import('../answer');
    const before = reviewCard({ fsrs: { s: 10, d: 5, dr: 0.9, lrt: NOW_S - 10 * 86_400 } });
    const labels = nextIntervals(before, fsrsCtx());
    expect(labels[2]).toEqual({ unit: 'days', value: 32 });
  });
});
