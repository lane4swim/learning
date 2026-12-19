// TC-228 (AC-IU-046-1; FR-099, API-017): browse.bulk with card ids, note ids and a {query, mode}
// selection: change deck, add and remove tags, suspend and unsuspend, bury and unbury, flag and
// delete (a pre-bulk backup first); each run is one undoable command; unknown actions and bad
// arguments are VALIDATION; the actions come from src/worker/services/browse/actions/ by file.
import 'fake-indexeddb/auto';
import { readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, Note } from '../../../src/domain/model/types';
import { RecallError } from '../../../src/shared/errors';
import { methods } from '../../../src/worker/rpc/methods/browse';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { listBackups, resetAutoBackup, setAutoBackupEnv } from '../../../src/worker/services/autoBackup';
import { bulkActionNames, setBulkEnv } from '../../../src/worker/services/browse/bulk';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { peekUndo, undoLast } from '../../../src/worker/services/undo';
import { createReader } from '../../../src/worker/store/repo';
import { dayNumber } from '../../../src/domain/scheduler/day';
import {
  NOON,
  cardOf,
  config,
  dayAt,
  deckOn,
  freshCollection,
  note,
  notetype,
  seed,
  servicesFor,
} from '../study/helpers';

const services: WorkerServices = servicesFor('recall-browse');
let restoreBackupEnv: () => void = () => undefined;
let restoreBulkEnv: () => void = () => undefined;

function ctx(): MethodContext {
  return {
    services,
    signal: new AbortController().signal,
    progress: () => undefined,
    throwIfCancelled: () => undefined,
  };
}

function bulk(params: unknown): Promise<{ affected: number }> {
  const fn = methods['browse.bulk'];
  if (!fn) return Promise.reject(new Error('browse.bulk is not registered'));
  return Promise.resolve().then(() => fn(params, ctx()) as { affected: number });
}

async function cards(): Promise<Map<number, Card>> {
  const all = await createReader(await collectionDb(services)).getAll('cards');
  return new Map(all.map((c) => [c.id, c]));
}

async function notes(): Promise<Map<number, Note>> {
  const all = await createReader(await collectionDb(services)).getAll('notes');
  return new Map(all.map((n) => [n.id, n]));
}

async function state(): Promise<string> {
  return JSON.stringify({ cards: [...(await cards()).values()], notes: [...(await notes()).values()] });
}

/** Runs a bulk call, checks that one undo restores everything, and returns the changed state. */
async function undoable(params: unknown, check: () => Promise<void>): Promise<number> {
  const before = await state();
  const { affected } = await bulk(params);
  await check();
  expect(await peekUndo(services)).toMatchObject({ label: expect.stringMatching(/^browse\./) as unknown });
  await undoLast(services);
  expect(await state()).toBe(before);
  return affected;
}

beforeEach(async () => {
  restoreBackupEnv = setAutoBackupEnv({ now: () => NOON, timezoneOffset: () => 0, log: () => undefined });
  restoreBulkEnv = setBulkEnv({ now: () => NOON });
  await freshCollection(services);
  const today = await dayAt(services, NOON);
  const reversed = (await notetype(services, 'Basic (and reversed card)')).id;
  await seed(services, {
    decks: [deckOn(today, 30, 'Lang', 1), deckOn(today, 40, 'Other', 1)],
    notes: [
      note(500, reversed, ['Haus', 'house'], ['de', 'Noun']),
      note(600, reversed, ['Baum', 'tree'], ['de']),
      note(700, reversed, ['Katze', 'cat'], []),
    ],
    cards: [
      cardOf(501, 500, 30, 'review', today, { ord: 0 }),
      cardOf(502, 500, 30, 'new', 1, { ord: 1 }),
      cardOf(601, 600, 30, 'learn', Math.floor(NOON / 1000), { ord: 0 }),
      cardOf(602, 600, 30, 'interday', today, { ord: 1 }),
      cardOf(701, 700, 40, 'new', 2, { ord: 0 }),
      cardOf(702, 700, 40, 'new', 3, { ord: 1 }),
    ],
  });
});
afterEach(() => {
  restoreBackupEnv();
  restoreBulkEnv();
  resetAutoBackup();
  closeCollectionDb();
});

describe('TC-228 browse.bulk', () => {
  it('registers every action by file from src/worker/services/browse/actions/', () => {
    const files = readdirSync('src/worker/services/browse/actions')
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .map((file) => file.replace(/\.ts$/, ''));
    expect([...bulkActionNames()].sort()).toEqual([...files].sort());
    expect(bulkActionNames()).toEqual(
      expect.arrayContaining([
        'setDeck',
        'addTags',
        'removeTags',
        'suspend',
        'unsuspend',
        'bury',
        'unbury',
        'flag',
        'delete',
      ]) as unknown,
    );
  });

  it('changes the deck of the selected cards (card ids)', async () => {
    const affected = await undoable(
      { ids: [501, 601], mode: 'cards', action: 'setDeck', args: { deckId: 40 } },
      async () => {
        const after = await cards();
        expect([after.get(501)?.did, after.get(601)?.did, after.get(502)?.did]).toEqual([40, 40, 30]);
        expect(after.get(501)?.mod).toBe(Math.floor(NOON / 1000));
      },
    );
    expect(affected).toBe(2);
  });

  it('changes the deck of every card of the selected notes (note ids)', async () => {
    const affected = await undoable(
      { ids: [500], mode: 'notes', action: 'setDeck', args: { deckId: 40 } },
      async () => {
        const after = await cards();
        expect([after.get(501)?.did, after.get(502)?.did, after.get(601)?.did]).toEqual([40, 40, 30]);
      },
    );
    expect(affected).toBe(2);
  });

  it('adds and removes tags on the notes of the selection, case-insensitively', async () => {
    let affected = await undoable(
      { ids: [501, 502, 701], mode: 'cards', action: 'addTags', args: { tags: ['noun', 'Animal'] } },
      async () => {
        const after = await notes();
        expect(after.get(500)?.tags).toEqual(['de', 'Noun', 'Animal']);
        expect(after.get(700)?.tags).toEqual(['noun', 'Animal']);
        expect(after.get(600)?.tags).toEqual(['de']);
      },
    );
    expect(affected).toBe(2);
    affected = await undoable(
      { ids: [500, 600, 700], mode: 'notes', action: 'removeTags', args: { tags: 'DE' } },
      async () => {
        const after = await notes();
        expect([after.get(500)?.tags, after.get(600)?.tags, after.get(700)?.tags]).toEqual([['Noun'], [], []]);
      },
    );
    expect(affected).toBe(2);
  });

  it('suspends and unsuspends, buries and unburies with the queue rules of §11.1', async () => {
    await undoable({ ids: [500, 600], mode: 'notes', action: 'suspend' }, async () => {
      const after = await cards();
      expect([501, 502, 601, 602].map((id) => after.get(id)?.queue)).toEqual([-1, -1, -1, -1]);
    });
    await bulk({ ids: [500, 600], mode: 'notes', action: 'suspend' });
    await undoable({ ids: [501, 502, 601, 602], mode: 'cards', action: 'unsuspend', args: {} }, async () => {
      const after = await cards();
      expect([501, 502, 601, 602].map((id) => after.get(id)?.queue)).toEqual([2, 0, 1, 3]);
    });
    await bulk({ ids: [501, 502, 601, 602], mode: 'cards', action: 'unsuspend' });

    await undoable({ ids: [501, 701], mode: 'cards', action: 'bury' }, async () => {
      const after = await cards();
      expect([after.get(501)?.queue, after.get(701)?.queue, after.get(502)?.queue]).toEqual([-3, -3, 0]);
    });
    await bulk({ ids: [501, 701], mode: 'cards', action: 'bury' });
    await undoable({ ids: [501, 701], mode: 'cards', action: 'unbury' }, async () => {
      const after = await cards();
      expect([after.get(501)?.queue, after.get(701)?.queue]).toEqual([2, 0]);
    });
  });

  it('flags the cards of a {query, mode} selection and removes the flag with 0', async () => {
    const affected = await undoable(
      { query: 'deck:Lang tag:de', mode: 'cards', action: 'flag', args: { flag: 3 } },
      async () => {
        const after = await cards();
        expect([501, 502, 601, 602, 701].map((id) => (after.get(id)?.flags ?? 0) & 7)).toEqual([3, 3, 3, 3, 0]);
      },
    );
    expect(affected).toBe(4);
    await bulk({ query: 'tag:noun', mode: 'notes', action: 'flag', args: { flag: 1 } });
    const flagged = await cards();
    expect([501, 502, 601].map((id) => (flagged.get(id)?.flags ?? 0) & 7)).toEqual([1, 1, 0]);
    await bulk({ query: 'flag:1', mode: 'cards', action: 'flag', args: { flag: 0 } });
    expect([...(await cards()).values()].every((c) => (c.flags & 7) === 0)).toBe(true);
  });

  it('deletes the notes of the selection after a pre-bulk backup, and undo brings them back', async () => {
    expect(await listBackups()).toHaveLength(0);
    const affected = await undoable({ ids: [601], mode: 'cards', action: 'delete' }, async () => {
      const backups = await listBackups();
      expect(backups.map((b) => b.kind)).toEqual(['pre-bulk']);
      const after = await cards();
      expect(after.has(601) || after.has(602)).toBe(false);
      expect((await notes()).has(600)).toBe(false);
      expect(after.size).toBe(4);
    });
    expect(affected).toBe(1);
  });

  it('writes nothing for an empty selection or a selection that changes nothing', async () => {
    expect(await bulk({ ids: [], mode: 'cards', action: 'suspend' })).toEqual({ affected: 0 });
    expect(await bulk({ ids: [701], mode: 'cards', action: 'unsuspend' })).toEqual({ affected: 0 });
    expect(await bulk({ query: 'tag:nothing', mode: 'notes', action: 'delete' })).toEqual({ affected: 0 });
    expect(await peekUndo(services)).toBeNull();
    expect(await listBackups()).toHaveLength(0);
  });

  it('refuses unknown actions and bad arguments with VALIDATION', async () => {
    const refused = async (params: unknown, field: string): Promise<void> => {
      const error = await bulk(params).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RecallError);
      expect(error).toMatchObject({ code: 'VALIDATION', details: { field } });
    };
    await refused({ ids: [501], mode: 'cards', action: 'explode' }, 'action');
    await refused({ ids: [501], mode: 'decks', action: 'suspend' }, 'mode');
    await refused({ ids: ['501'], mode: 'cards', action: 'suspend' }, 'ids');
    await refused({ mode: 'cards', action: 'suspend' }, 'ids');
    await refused({ ids: [501], query: 'x', mode: 'cards', action: 'suspend' }, 'ids');
    await refused({ query: 'deck:(', mode: 'cards', action: 'suspend' }, 'query');
    await refused({ ids: [501], mode: 'cards', action: 'flag', args: { flag: 8 } }, 'args.flag');
    await refused({ ids: [501], mode: 'cards', action: 'flag' }, 'args.flag');
    await refused({ ids: [501], mode: 'cards', action: 'setDeck', args: { deckId: 999 } }, 'args.deckId');
    await refused({ ids: [501], mode: 'cards', action: 'setDeck', args: {} }, 'args.deckId');
    await refused({ ids: [501], mode: 'cards', action: 'addTags', args: { tags: [] } }, 'args.tags');
    await refused({ ids: [501], mode: 'cards', action: 'removeTags', args: { tags: 5 } }, 'args.tags');
    expect(await peekUndo(services)).toBeNull();
  });
});

describe('browse.today', () => {
  it('returns the scheduler day the Due column counts from', async () => {
    const fn = methods['browse.today'];
    if (!fn) throw new Error('browse.today is not registered');
    const result = (await fn({}, ctx())) as { today: number; now: number };
    expect(result.today).toBe(dayNumber(await config(services), result.now, new Date(result.now).getTimezoneOffset()));
    expect(() => fn({ x: 1 }, ctx())).toThrow(RecallError);
  });
});
