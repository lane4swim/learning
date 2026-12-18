// Undo (plan IU-025, API-014, spec §11.3): TC-166 undo of an answer, TC-167 stack limit and
// clearing rules.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DailyStats } from '../../../src/domain/model/types';
import { methods as undoMethods } from '../../../src/worker/rpc/methods/undo';
import type { MethodContext } from '../../../src/worker/rpc/types';
import { buryCards, flagCards, markNotes, suspendCards } from '../../../src/worker/services/cardActions';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { answerCard, startSession } from '../../../src/worker/services/study';
import { peekUndo, undoLast } from '../../../src/worker/services/undo';
import { createReader, createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';
import { call, ctxFor, fileOf, newProfile } from '../restore/helpers';
import { contextFor, runImport, textFile } from '../text/helpers';
import {
  NOON,
  cardOf,
  clock,
  dayAt,
  deckOn,
  freshCollection,
  getCard,
  note,
  notetype,
  presetWith,
  seed,
  servicesFor,
  snapshot,
} from '../study/helpers';

const services = servicesFor('recall-undo');
let today = 0;
let reversed = 0;

beforeEach(async () => {
  await freshCollection(services);
  today = await dayAt(services, NOON);
  reversed = (await notetype(services, 'Basic (and reversed card)')).id;
});
afterEach(() => {
  closeCollectionDb();
});

/** Lang (30) ⊃ Lang::German (31); preset 2 buries siblings and suspends leeches. */
async function seedLeechNote(): Promise<void> {
  await seed(services, {
    presets: [
      presetWith(2, { buryNew: true, buryReviews: true, buryInterday: true }, (p) => {
        p.lapse = { ...p.lapse, leechFails: 8, leechAction: 0 };
      }),
    ],
    decks: [deckOn(today, 30, 'Lang', 2), deckOn(today, 31, 'Lang::German', 2)],
    notes: [note(500, reversed, ['Haus', 'house']), note(600, reversed, ['Baum', 'tree'])],
    cards: [
      cardOf(501, 500, 31, 'review', today, { lapses: 7, ord: 0 }),
      cardOf(502, 500, 31, 'new', 1, { ord: 1 }),
      cardOf(601, 600, 31, 'review', today, { ord: 0 }),
    ],
  });
}

/** Everything an answer writes, without the undo store itself. */
async function state(): Promise<Record<string, unknown[]>> {
  const all = await snapshot(services);
  delete all.undo;
  return all;
}

async function stats(): Promise<DailyStats[]> {
  return createReader(await collectionDb(services)).getAll('dailyStats');
}

describe('TC-166 undo after an answer', () => {
  it('restores the card, deletes the revlog row and inverts the aggregates, in one call', async () => {
    await seedLeechNote();
    const time = clock(NOON);
    const start = await startSession(services, 30, time.env);
    expect(start.card?.cardId).toBe(501);
    const before = await state();

    time.set(NOON + 5000);
    // Again on the leech candidate: lapse 8 → leech tag, suspended; the new sibling is buried.
    await answerCard(services, { sessionId: start.sessionId, cardId: 501, rating: 1, timeMs: 4000 }, time.env);
    const after = await state();
    expect(after.revlog).toHaveLength(1);
    expect((await getCard(services, 502))?.queue).toBe(-2);
    expect(await peekUndo(services)).toEqual({ label: 'study.answer' });

    await expect(undoLast(services)).resolves.toEqual({ label: 'study.answer', restoredCard: 501 });
    expect(await state()).toEqual(before);
    expect(await peekUndo(services)).toBeNull();
  });

  it('inverts the day record instead of restoring a snapshot: other answers of the day stay counted', async () => {
    await seedLeechNote();
    const time = clock(NOON);
    const start = await startSession(services, 30, time.env);
    time.set(NOON + 5000);
    await answerCard(services, { sessionId: start.sessionId, cardId: 501, rating: 3, timeMs: 4000 }, time.env);
    time.set(NOON + 9000);
    await answerCard(services, { sessionId: start.sessionId, cardId: 601, rating: 3, timeMs: 2000 }, time.env);
    const [day] = await stats();
    expect(day?.count).toBe(2);

    // A change to the record that is not on the undo stack (e.g. stats.rebuild) survives the undo.
    const db = await collectionDb(services);
    await runCommand(db, ['dailyStats'], services.lock, async (tx) => {
      if (day) await createRepo(tx).put('dailyStats', { ...day, count: day.count + 5, timeMs: day.timeMs + 500 });
    });

    await undoLast(services);
    const [inverted] = await stats();
    expect(inverted).toMatchObject({
      count: 6,
      timeMs: 4000 + 500,
      byType: day?.byType.map((n, i) => (i === 1 ? n - 1 : n)),
    });
    expect((await createReader(db).getAll('revlog')).map((r) => r.cid)).toEqual([501]);
  });

  it('deletes the day record that the undone answer created', async () => {
    await seedLeechNote();
    const time = clock(NOON);
    const start = await startSession(services, 30, time.env);
    await answerCard(services, { sessionId: start.sessionId, cardId: 501, rating: 3, timeMs: 1000 }, time.env);
    expect(await stats()).toHaveLength(1);
    await undoLast(services);
    expect(await stats()).toEqual([]);
  });

  it('undoes card actions with their label; the RPC method returns null on an empty stack', async () => {
    await seedLeechNote();
    const time = clock(NOON);
    const before = await state();
    await buryCards(services, { noteId: 500 }, true, time.env);
    await suspendCards(services, { cardId: 601 }, true, time.env);
    await flagCards(services, { cardId: 601 }, 3, time.env);
    await markNotes(services, { noteId: 600 }, true, time.env);
    const ctx = { services } as MethodContext;
    const undo = () => Promise.resolve().then(() => undoMethods.undo?.({}, ctx));
    expect(await undo()).toEqual({ label: 'study.mark' });
    expect(await undo()).toEqual({ label: 'study.flag', restoredCard: 601 });
    expect(await undo()).toEqual({ label: 'study.suspend', restoredCard: 601 });
    expect(await undo()).toEqual({ label: 'study.bury' });
    expect(await state()).toEqual(before);
    expect(await undo()).toBeNull();
    await expect(Promise.resolve().then(() => undoMethods['undo.peek']?.({}, ctx))).resolves.toBeNull();
  });
});

describe('TC-167 stack limit and clearing', () => {
  it('31 commands: the first is no longer undoable', async () => {
    await seedLeechNote();
    const time = clock(NOON);
    for (let i = 0; i < 31; i += 1) await flagCards(services, { cardId: 601 }, (i % 7) + 1, time.env);
    expect((await getCard(services, 601))?.flags).toBe((30 % 7) + 1);
    for (let i = 0; i < 30; i += 1) expect(await undoLast(services)).not.toBeNull();
    expect(await undoLast(services)).toBeNull();
    // The state after the first command stays: it fell off the stack.
    expect((await getCard(services, 601))?.flags).toBe(1);
  });

  it('a text import clears the stack', async () => {
    await seedLeechNote();
    const time = clock(NOON);
    for (let i = 0; i < 3; i += 1) await flagCards(services, { cardId: 601 }, i + 1, time.env);
    expect(await peekUndo(services)).not.toBeNull();
    const report = await runImport(contextFor(services), textFile('Hund\tdog\n'), {});
    expect(report.counts.added).toBe(1);
    expect(await peekUndo(services)).toBeNull();
    expect(await undoLast(services)).toBeNull();
    expect((await getCard(services, 601))?.flags).toBe(3);
  });

  it('a cancelled import keeps the stack', async () => {
    await seedLeechNote();
    const time = clock(NOON);
    await flagCards(services, { cardId: 601 }, 2, time.env);
    const ctx = contextFor(services, (p) => p.phase !== '' && p.done > 0);
    await expect(runImport(ctx, textFile('Hund\tdog\n'), {})).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(await peekUndo(services)).toEqual({ label: 'study.flag' });
  });

  it('a restore leaves no undo entries (the restored collection starts with an empty stack)', async () => {
    const profile = await newProfile(NOON);
    const basic = (await notetype(profile.services, 'Basic')).id;
    const db = await collectionDb(profile.services);
    await runCommand(db, ['notes', 'cards'], profile.services.lock, async (tx) => {
      const repo = createRepo(tx);
      await repo.put('notes', note(900, basic, ['a', 'b']));
      await repo.put('cards', cardOf(901, 900, 1, 'new', 1));
    });
    const backup = await call<{ blob: Blob }>('export.run', { kind: 'backup' }, ctxFor(profile.services));
    await flagCards(profile.services, { cardId: 901 }, 2, clock(NOON).env);
    expect(await peekUndo(profile.services)).not.toBeNull();
    await call(
      'import.run',
      { kind: 'backup', file: fileOf(new Uint8Array(await backup.blob.arrayBuffer())) },
      ctxFor(profile.services),
    );
    expect(await peekUndo(profile.services)).toBeNull();
    expect((await getCard(profile.services, 901))?.flags).toBe(0);
  });
});
