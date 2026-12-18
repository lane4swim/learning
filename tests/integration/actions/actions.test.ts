// Card and note actions (plan IU-025, API-013): TC-165 bury, suspend, flag and mark change exactly
// the targeted records.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, Note } from '../../../src/domain/model/types';
import { methods } from '../../../src/worker/rpc/methods/cardActions';
import type { MethodContext } from '../../../src/worker/rpc/types';
import { buryCards, flagCards, markNotes, suspendCards } from '../../../src/worker/services/cardActions';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { createReader } from '../../../src/worker/store/repo';
import {
  NOON,
  cardOf,
  clock,
  dayAt,
  deckOn,
  freshCollection,
  note,
  notetype,
  seed,
  servicesFor,
} from '../study/helpers';

const services = servicesFor('recall-actions');
const time = clock(NOON);
let today = 0;

beforeEach(async () => {
  await freshCollection(services);
  today = await dayAt(services, NOON);
  const reversed = (await notetype(services, 'Basic (and reversed card)')).id;
  await seed(services, {
    decks: [deckOn(today, 30, 'Lang', 1)],
    notes: [note(500, reversed, ['Haus', 'house'], ['de']), note(600, reversed, ['Baum', 'tree'])],
    cards: [
      cardOf(501, 500, 30, 'review', today, { ord: 0 }),
      cardOf(502, 500, 30, 'new', 1, { ord: 1 }),
      cardOf(601, 600, 30, 'learn', Math.floor(NOON / 1000), { ord: 0 }),
      cardOf(602, 600, 30, 'interday', today, { ord: 1 }),
    ],
  });
});
afterEach(() => {
  closeCollectionDb();
});

async function cards(): Promise<Map<number, Card>> {
  const all = await createReader(await collectionDb(services)).getAll('cards');
  return new Map(all.map((c) => [c.id, c]));
}

async function notes(): Promise<Map<number, Note>> {
  const all = await createReader(await collectionDb(services)).getAll('notes');
  return new Map(all.map((n) => [n.id, n]));
}

/** The records that differ between two snapshots. */
function changed<T>(before: Map<number, T>, after: Map<number, T>): number[] {
  return [...after.keys()].filter((id) => JSON.stringify(before.get(id)) !== JSON.stringify(after.get(id))).sort();
}

describe('TC-165 card and note actions change exactly the targeted records', () => {
  it('bury card: queue −3 on that card only, mod stamped', async () => {
    const before = await cards();
    await expect(buryCards(services, { cardId: 501 }, true, time.env)).resolves.toEqual({ changed: 1 });
    const after = await cards();
    expect(changed(before, after)).toEqual([501]);
    expect(after.get(501)?.queue).toBe(-3);
    expect(after.get(501)?.mod).toBe(Math.floor(NOON / 1000));
  });

  it('bury note: queue −3 on every card of the note, not on other notes', async () => {
    const before = await cards();
    await expect(buryCards(services, { noteId: 600 }, true, time.env)).resolves.toEqual({ changed: 2 });
    const after = await cards();
    expect(changed(before, after)).toEqual([601, 602]);
    expect([after.get(601)?.queue, after.get(602)?.queue]).toEqual([-3, -3]);
  });

  it('suspend card and note: queue −1 on the targets only', async () => {
    const before = await cards();
    await suspendCards(services, { cardId: 502 }, true, time.env);
    let after = await cards();
    expect(changed(before, after)).toEqual([502]);
    expect(after.get(502)?.queue).toBe(-1);

    await suspendCards(services, { noteId: 600 }, true, time.env);
    after = await cards();
    expect(changed(before, after)).toEqual([502, 601, 602]);
    expect([after.get(601)?.queue, after.get(602)?.queue]).toEqual([-1, -1]);
    expect(after.get(501)?.queue).toBe(2);
  });

  it('bury leaves a suspended card suspended', async () => {
    await suspendCards(services, { cardId: 501 }, true, time.env);
    await expect(buryCards(services, { noteId: 500 }, true, time.env)).resolves.toEqual({ changed: 1 });
    const after = await cards();
    expect([after.get(501)?.queue, after.get(502)?.queue]).toEqual([-1, -3]);
  });

  it('flag 1–7 on a card, the flag bits only; 0 removes the flag; a note flags all its cards', async () => {
    for (let flag = 1; flag <= 7; flag += 1) {
      await flagCards(services, { cardId: 501 }, flag, time.env);
      expect((await cards()).get(501)?.flags).toBe(flag);
    }
    const before = await cards();
    await flagCards(services, { cardId: 501 }, 0, time.env);
    const after = await cards();
    expect(changed(before, after)).toEqual([501]);
    expect(after.get(501)?.flags).toBe(0);

    await flagCards(services, { noteId: 600 }, 4, time.env);
    const flagged = await cards();
    expect([flagged.get(601)?.flags, flagged.get(602)?.flags, flagged.get(502)?.flags]).toEqual([4, 4, 0]);
  });

  it('flag keeps the higher bits of flags', async () => {
    await seed(services, { cards: [cardOf(701, 600, 30, 'new', 2, { ord: 2, flags: 0b1000_0011 })] });
    await flagCards(services, { cardId: 701 }, 5, time.env);
    expect((await cards()).get(701)?.flags).toBe(0b1000_0101);
  });

  it('mark: tag `marked` on the note only (by card or note id), unmark removes it; cards unchanged', async () => {
    const beforeCards = await cards();
    const before = await notes();
    await markNotes(services, { cardId: 502 }, true, time.env);
    let after = await notes();
    expect(changed(before, after)).toEqual([500]);
    expect(after.get(500)?.tags).toEqual(['de', 'marked']);
    expect(changed(beforeCards, await cards())).toEqual([]);

    // Marking twice adds no second tag; nothing changes.
    await expect(markNotes(services, { noteId: 500 }, true, time.env)).resolves.toEqual({ changed: 0 });
    await markNotes(services, { noteId: 500 }, false, time.env);
    after = await notes();
    expect(after.get(500)?.tags).toEqual(['de']);
    expect(after.get(600)?.tags).toEqual([]);
  });

  it('unknown targets are NOT_FOUND, bad parameters are VALIDATION (RPC)', async () => {
    await expect(buryCards(services, { cardId: 999 }, true, time.env)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(markNotes(services, { noteId: 999 }, true, time.env)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const ctx = { services } as MethodContext;
    const call = (name: string, params: unknown) => Promise.resolve().then(() => methods[name]?.(params, ctx));
    await expect(call('study.flag', { cardId: 501, flag: 8 })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(call('study.bury', { cardId: 501, noteId: 500 })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(call('study.suspend', {})).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(call('study.mark', { noteId: 'x' })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(call('study.bury', { cardId: 501 })).resolves.toEqual({ changed: 1 });
  });
});
