// FR-086, BR-039: memory states from a card's revlog, or from its SM-2 fields (plan IU-023).
import { describe, expect, it } from 'vitest';
import { CONFIG, NOW, PRESET, card, reviewCard } from '../../../../tests/scenarios/sched/fixtures';
import type { RevlogEntry } from '../../model/types';
import { memoryStateFromRevlog } from './history';
import { createFsrsModel } from './model';

const DAY_MS = 86_400_000;
const model = createFsrsModel(PRESET);

function entry(daysAgo: number, ease: RevlogEntry['ease'], type: RevlogEntry['type'], extra = 0): RevlogEntry {
  return { id: NOW - daysAgo * DAY_MS + extra, cid: 1, ease, ivl: 1, lastIvl: 0, factor: 0, time: 1000, type };
}

describe('memoryStateFromRevlog', () => {
  it('replays the answers in order with elapsed scheduler days', () => {
    const revlog = [entry(30, 3, 0), entry(30, 3, 0, 600_000), entry(28, 3, 1), entry(20, 1, 1), entry(19, 3, 2)];
    const result = memoryStateFromRevlog(reviewCard(), revlog, model, CONFIG);
    let state = model.next(null, 0, 3);
    state = model.next(state, 0, 3);
    state = model.next(state, 2, 3);
    state = model.next(state, 8, 1);
    state = model.next(state, 1, 3);
    expect(result.source).toBe('history');
    expect(result.state).toEqual(state);
    expect(result.lrt).toBe(Math.floor((NOW - 19 * DAY_MS) / 1000));
  });

  it('sorts entries and ignores manual entries (ease 0)', () => {
    const revlog = [entry(28, 3, 1), entry(30, 3, 0), { ...entry(29, 0, 4) }];
    const sorted = memoryStateFromRevlog(reviewCard(), revlog, model, CONFIG);
    const plain = memoryStateFromRevlog(reviewCard(), [entry(30, 3, 0), entry(28, 3, 1)], model, CONFIG);
    expect(sorted).toEqual(plain);
  });

  it('starts after the last reset (a manual entry with ivl 0)', () => {
    const reset = { ...entry(25, 0, 4), ivl: 0 };
    const revlog = [entry(30, 3, 0), entry(28, 1, 1), reset, entry(10, 4, 0)];
    const result = memoryStateFromRevlog(reviewCard(), revlog, model, CONFIG);
    expect(result.state).toEqual(model.next(null, 0, 4));
  });

  it('a history that does not start with learning is not usable: SM-2 fields are used', () => {
    const result = memoryStateFromRevlog(reviewCard({ ivl: 20, factor: 2500 }), [entry(5, 3, 1)], model, CONFIG);
    expect(result.source).toBe('sm2');
    expect(result.state).toEqual(model.fromSm2(2500, 20));
  });

  it('a review card with no history gets the SM-2 derived state; a new card gets none', () => {
    expect(memoryStateFromRevlog(reviewCard({ ivl: 20 }), [], model, CONFIG).source).toBe('sm2');
    expect(memoryStateFromRevlog(card(), [], model, CONFIG)).toEqual({ state: null, source: 'none' });
  });

  it('derives S from the interval (R = 0.9 at ivl) and D from the ease, clamped to [1, 10]', () => {
    const state = model.fromSm2(2500, 20);
    expect(state.stability).toBeCloseTo(20, 6);
    expect(state.difficulty).toBeGreaterThanOrEqual(1);
    expect(state.difficulty).toBeLessThanOrEqual(10);
    expect(model.fromSm2(1300, 20).difficulty).toBeGreaterThan(model.fromSm2(3000, 20).difficulty);
  });
});
