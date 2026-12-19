// TC-233 (AC-IU-047-3; FR-094, API-017): browse.bulk reset (forget), reposition and setDue with
// Anki's semantics. Reset puts cards back into the new queue at the end (one position per card,
// as in Anki, D-58) or at their original position, optionally resetting reps and lapses, takes
// them out of a filtered deck and logs a manual revlog entry; reposition renumbers selected new cards
// (start, step, randomise, shift the others); set due date takes "0", "1-7" or "3!" ("!" also
// sets the interval) and logs a rescheduled entry. Each run is one undoable command.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, DailyStats, RevlogEntry } from '../../../src/domain/model/types';
import { dayNumber } from '../../../src/domain/scheduler/day';
import { methods } from '../../../src/worker/rpc/methods/browse';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { setBulkEnv } from '../../../src/worker/services/browse/bulk';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { peekUndo, undoLast } from '../../../src/worker/services/undo';
import { createReader } from '../../../src/worker/store/repo';
import {
  NOON,
  cardOf,
  config,
  deckOn,
  freshCollection,
  note,
  notetype,
  presetWith,
  seed,
  servicesFor,
} from '../study/helpers';

const services: WorkerServices = servicesFor('recall-browse-scheduling');
let restoreBulkEnv: () => void = () => undefined;
let today = 0;

function ctx(): MethodContext {
  return {
    services,
    signal: new AbortController().signal,
    progress: () => undefined,
    throwIfCancelled: () => undefined,
  };
}

function bulk(action: string, ids: number[], args?: unknown): Promise<{ affected: number }> {
  const fn = methods['browse.bulk'];
  if (!fn) return Promise.reject(new Error('browse.bulk is not registered'));
  return Promise.resolve().then(() => fn({ ids, mode: 'cards', action, args }, ctx()) as { affected: number });
}

async function cards(): Promise<Map<number, Card>> {
  const all = await createReader(await collectionDb(services)).getAll('cards');
  return new Map(all.map((c) => [c.id, c]));
}

async function card(id: number): Promise<Card> {
  const found = (await cards()).get(id);
  if (!found) throw new Error(`card ${String(id)} missing`);
  return found;
}

async function revlog(): Promise<RevlogEntry[]> {
  return createReader(await collectionDb(services)).getAll('revlog');
}

async function stats(): Promise<DailyStats[]> {
  return createReader(await collectionDb(services)).getAll('dailyStats');
}

async function state(): Promise<string> {
  const reader = createReader(await collectionDb(services));
  return JSON.stringify({
    cards: await reader.getAll('cards'),
    revlog: await reader.getAll('revlog'),
    dailyStats: await reader.getAll('dailyStats'),
    meta: await reader.get('meta', 'config'),
  });
}

/** Runs the action, checks that one undo restores everything, and returns `affected`. */
async function undoable(action: string, ids: number[], args: unknown, check: () => Promise<void>): Promise<number> {
  const before = await state();
  const { affected } = await bulk(action, ids, args);
  await check();
  expect(await peekUndo(services)).toMatchObject({ label: `browse.${action}` });
  await undoLast(services);
  expect(await state()).toBe(before);
  return affected;
}

beforeEach(async () => {
  restoreBulkEnv = setBulkEnv({ now: () => NOON });
  await freshCollection(services);
  const cfg = await config(services);
  today = dayNumber(cfg, NOON, new Date(NOON).getTimezoneOffset());
  const basic = (await notetype(services, 'Basic (and reversed card)')).id;
  await seed(services, {
    presets: [presetWith(7, {}, (p) => (p.new.initialFactor = 2300))],
    decks: [deckOn(today, 30, 'Lang', 7)],
    notes: [500, 600, 700, 800, 900].map((id) => note(id, basic, [`F${String(id)}`, `B${String(id)}`])),
    cards: [
      cardOf(501, 500, 30, 'review', today + 3, { ivl: 10, lapses: 2, fsrs: { s: 9, d: 5 } }),
      cardOf(502, 500, 30, 'new', 7, { ord: 1 }),
      cardOf(601, 600, 90, 'learn', Math.floor(NOON / 1000), { odid: 30, odue: 5, reps: 1 }),
      cardOf(701, 700, 30, 'new', 1),
      cardOf(702, 700, 30, 'new', 1, { ord: 1 }),
      cardOf(801, 800, 30, 'new', 2),
      cardOf(901, 900, 30, 'new', 3),
    ],
    config: { nextPos: 10 },
  });
});

afterEach(() => {
  restoreBulkEnv();
  closeCollectionDb();
});

describe('TC-233 reset (forget)', () => {
  it('puts cards at the end of the new queue, one position per card, and logs a manual entry', async () => {
    const affected = await undoable('reset', [501, 502, 601], { restorePosition: false }, async () => {
      const a = await card(501);
      expect(a).toMatchObject({ type: 0, queue: 0, due: 10, ivl: 0, factor: 0, left: 0, reps: 5, lapses: 2 });
      expect(a.fsrs).toBeUndefined();
      expect(await card(502)).toMatchObject({ type: 0, queue: 0, due: 11 });
      expect(await card(601)).toMatchObject({ type: 0, queue: 0, due: 12, did: 30, odid: 0, odue: 0 });
      expect((await config(services)).nextPos).toBe(13);
      const log = (await revlog()).sort((x, y) => x.cid - y.cid);
      expect(log.map((r) => [r.cid, r.type, r.ease, r.ivl, r.lastIvl, r.time])).toEqual([
        [501, 4, 0, 0, 10, 0],
        [502, 4, 0, 0, 0, 0],
        [601, 4, 0, 0, 0, 0],
      ]);
      expect(await stats()).toEqual([
        expect.objectContaining({ day: today, did: 30, count: 0, byType: [0, 0, 0, 0, 3] }) as unknown,
      ]);
    });
    expect(affected).toBe(3);
  });

  it('resets reps and lapses when asked to', async () => {
    await bulk('reset', [501], { restorePosition: false, resetCounts: true });
    expect(await card(501)).toMatchObject({ reps: 0, lapses: 0, queue: 0 });
  });

  it('restores the original position a card had before set due date took it out of the new queue', async () => {
    await bulk('setDue', [502], { days: '5' });
    expect(await card(502)).toMatchObject({ type: 2, queue: 2, due: today + 5, originalPosition: 7 });
    await bulk('reset', [502, 501], { restorePosition: true });
    const restored = await card(502);
    expect(restored).toMatchObject({ type: 0, queue: 0, due: 7 });
    expect(restored.originalPosition).toBeUndefined();
    expect(restored.extra).toBeUndefined();
    // A card without a stored position goes to the end.
    expect(await card(501)).toMatchObject({ queue: 0, due: 10 });
  });

  it('validates its arguments', async () => {
    await expect(bulk('reset', [501], { restorePosition: 'yes' })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'args.restorePosition' },
    });
    await expect(bulk('reset', [501], { resetCounts: 1 })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'args.resetCounts' },
    });
  });
});

describe('TC-233 reposition', () => {
  it('numbers the selected new cards from start by step in their order, one position per note', async () => {
    const affected = await undoable('reposition', [901, 801, 702, 701, 501], { start: 20, step: 5 }, async () => {
      const after = await cards();
      expect([701, 702, 801, 901, 502, 501].map((id) => after.get(id)?.due)).toEqual([20, 20, 25, 30, 7, today + 3]);
      expect((await config(services)).nextPos).toBe(31);
      expect(await revlog()).toEqual([]);
    });
    expect(affected).toBe(4);
  });

  it('shifts the other new cards to make room', async () => {
    await bulk('reposition', [901], { start: 2, step: 1, shift: true });
    const after = await cards();
    expect([701, 702, 801, 901, 502].map((id) => after.get(id)?.due)).toEqual([1, 1, 3, 2, 8]);
    expect((await config(services)).nextPos).toBe(11);
  });

  it('randomises the order of the notes', async () => {
    await bulk('reposition', [701, 702, 801, 901], { start: 0, step: 1, randomize: true });
    const after = await cards();
    expect(after.get(701)?.due).toBe(after.get(702)?.due);
    expect([701, 801, 901].map((id) => after.get(id)?.due).sort()).toEqual([0, 1, 2]);
  });

  it('validates its arguments', async () => {
    const cases: Array<[unknown, string]> = [
      [{ start: -1, step: 1 }, 'args.start'],
      [{ step: 1 }, 'args.start'],
      [{ start: 0, step: 0 }, 'args.step'],
      [{ start: 0, step: 1.5 }, 'args.step'],
      [{ start: 0, step: 1, randomize: 'x' }, 'args.randomize'],
      [{ start: 0, step: 1, shift: 1 }, 'args.shift'],
    ];
    for (const [args, field] of cases) {
      await expect(bulk('reposition', [701], args)).rejects.toMatchObject({ code: 'VALIDATION', details: { field } });
    }
  });
});

describe('TC-233 set due date', () => {
  it('"0" makes a review card due today and keeps its interval', async () => {
    await undoable('setDue', [501], { days: '0' }, async () => {
      expect(await card(501)).toMatchObject({ type: 2, queue: 2, due: today, ivl: 10, factor: 2500 });
      expect((await revlog()).map((r) => [r.cid, r.type, r.ease, r.ivl, r.lastIvl, r.factor])).toEqual([
        [501, 5, 0, 10, 10, 2500],
      ]);
      expect(await stats()).toEqual([
        expect.objectContaining({ day: today, did: 30, byType: [0, 0, 0, 0, 1] }) as unknown,
      ]);
    });
  });

  it('"3!" also sets the interval', async () => {
    await bulk('setDue', [501], { days: '3!' });
    expect(await card(501)).toMatchObject({ due: today + 3, ivl: 3 });
  });

  it('turns new and learning cards into review cards with the preset ease, out of a filtered deck', async () => {
    const affected = await undoable('setDue', [502, 601], { days: '2' }, async () => {
      expect(await card(502)).toMatchObject({ type: 2, queue: 2, due: today + 2, ivl: 2, factor: 2300 });
      expect(await card(601)).toMatchObject({
        type: 2,
        queue: 2,
        due: today + 2,
        ivl: 2,
        factor: 2500,
        did: 30,
        odid: 0,
        odue: 0,
      });
    });
    expect(affected).toBe(2);
  });

  it('"1-7" picks a day in the range for each card', async () => {
    await bulk('setDue', [701, 702, 801, 901], { days: '1-7' });
    for (const c of (await cards()).values()) {
      if (c.nid === 500 || c.nid === 600) continue;
      expect(c.due).toBeGreaterThanOrEqual(today + 1);
      expect(c.due).toBeLessThanOrEqual(today + 7);
      expect(c.ivl).toBe(c.due - today);
    }
  });

  it('validates the days', async () => {
    for (const days of ['', 'abc', '7-1', '-1', '1-', 5, undefined]) {
      await expect(bulk('setDue', [501], { days })).rejects.toMatchObject({
        code: 'VALIDATION',
        details: { field: 'args.days' },
      });
    }
  });
});
