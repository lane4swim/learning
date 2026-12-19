// TC-232 (AC-IU-047-2; FR-100, API-017): browse.bulk findReplace replaces plain text or a regular
// expression, with or without matching case, in chosen fields or all fields of the selected notes
// (the notes of selected cards in card mode); only matching fields change, derived fields are
// recomputed, a template that becomes non-empty gets its card, an invalid regex is VALIDATION, and
// one undo restores everything.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, Note } from '../../../src/domain/model/types';
import { methods } from '../../../src/worker/rpc/methods/browse';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { setBulkEnv } from '../../../src/worker/services/browse/bulk';
import { closeCollectionDb, collectionDb, deriveFields } from '../../../src/worker/services/collection';
import { peekUndo, undoLast } from '../../../src/worker/services/undo';
import { createReader } from '../../../src/worker/store/repo';
import { NOON, cardOf, dayAt, deckOn, freshCollection, note, notetype, seed, servicesFor } from '../study/helpers';

const services: WorkerServices = servicesFor('recall-find-replace');
let restoreBulkEnv: () => void = () => undefined;
let optionalReversed = 0;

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

function findReplace(ids: number[], args: Record<string, unknown>, mode: 'notes' | 'cards' = 'notes') {
  return bulk({ ids, mode, action: 'findReplace', args });
}

async function notes(): Promise<Map<number, Note>> {
  const all = await createReader(await collectionDb(services)).getAll('notes');
  return new Map(all.map((n) => [n.id, n]));
}

async function cards(): Promise<Card[]> {
  return createReader(await collectionDb(services)).getAll('cards');
}

async function state(): Promise<string> {
  const reader = createReader(await collectionDb(services));
  return JSON.stringify({
    notes: await reader.getAll('notes'),
    cards: await reader.getAll('cards'),
    meta: await reader.get('meta', 'config'),
  });
}

async function fields(id: number): Promise<string[] | undefined> {
  return (await notes()).get(id)?.fields;
}

beforeEach(async () => {
  restoreBulkEnv = setBulkEnv({ now: () => NOON });
  await freshCollection(services);
  const today = await dayAt(services, NOON);
  const basic = (await notetype(services, 'Basic')).id;
  optionalReversed = (await notetype(services, 'Basic (optional reversed card)')).id;
  await seed(services, {
    decks: [deckOn(today, 30, 'Lang', 1)],
    notes: [
      note(500, basic, ['Haus', 'house <b>Haus</b>'], ['de']),
      note(600, basic, ['Baum', 'tree'], ['de']),
      note(700, basic, ['Katze', 'cat'], []),
      note(800, optionalReversed, ['Hund', 'dog', ''], []),
    ],
    cards: [
      cardOf(501, 500, 30, 'review', today),
      cardOf(601, 600, 30, 'new', 1),
      cardOf(701, 700, 30, 'new', 2),
      cardOf(801, 800, 30, 'new', 3),
    ],
  });
});

afterEach(() => {
  restoreBulkEnv();
  closeCollectionDb();
});

describe('TC-232 browse.bulk findReplace', () => {
  it('replaces plain text in all fields, ignoring case by default, and recomputes derived fields', async () => {
    const { affected } = await findReplace([500, 600], { find: 'haus', replace: 'Heim' });
    expect(affected).toBe(1);
    const after = await notes();
    expect(after.get(500)?.fields).toEqual(['Heim', 'house <b>Heim</b>']);
    expect(after.get(600)?.fields).toEqual(['Baum', 'tree']);
    const derived = await deriveFields(['Heim', 'house <b>Heim</b>'], { sortf: 0 });
    expect(after.get(500)).toMatchObject({ ...derived, mod: Math.floor(NOON / 1000) });
    expect(after.get(600)?.mod).toBe(0);
  });

  it('matches case when asked to', async () => {
    const { affected } = await findReplace([500], { find: 'haus', replace: 'X', matchCase: true });
    expect(affected).toBe(0);
    expect(await fields(500)).toEqual(['Haus', 'house <b>Haus</b>']);
    await findReplace([500], { find: 'Haus', replace: 'X', matchCase: true });
    expect(await fields(500)).toEqual(['X', 'house <b>X</b>']);
  });

  it('treats the search text literally unless regex is set', async () => {
    await findReplace([700], { find: 'K.t', replace: '?' });
    expect(await fields(700)).toEqual(['Katze', 'cat']);
    await findReplace([700], { find: '^(\\w)(\\w+)$', replace: '$2$1', regex: true });
    expect(await fields(700)).toEqual(['atzeK', 'atc']);
  });

  it('changes only the chosen fields', async () => {
    const { affected } = await findReplace([500, 600, 700], { find: 'a', replace: '4', fields: ['Back'] });
    expect(affected).toBe(2);
    const after = await notes();
    expect(after.get(500)?.fields).toEqual(['Haus', 'house <b>H4us</b>']);
    expect(after.get(600)?.fields).toEqual(['Baum', 'tree']);
    expect(after.get(700)?.fields).toEqual(['Katze', 'c4t']);
  });

  it('works on the notes of selected cards in card mode', async () => {
    const { affected } = await findReplace([601], { find: 'tree', replace: 'Baum' }, 'cards');
    expect(affected).toBe(1);
    expect(await fields(600)).toEqual(['Baum', 'Baum']);
  });

  it('adds the card of a template that the replacement makes non-empty', async () => {
    const before = (await cards()).filter((c) => c.nid === 800);
    expect(before.map((c) => c.ord)).toEqual([0]);
    await findReplace([800], { find: '^$', replace: 'y', regex: true, fields: ['Add Reverse'] });
    const after = (await cards()).filter((c) => c.nid === 800).sort((a, b) => a.ord - b.ord);
    expect(after.map((c) => [c.ord, c.type, c.queue, c.did])).toEqual([
      [0, 0, 0, 30],
      [1, 0, 0, 30],
    ]);
  });

  it('is one undoable command', async () => {
    const before = await state();
    await findReplace([500, 600, 700, 800], { find: 'a', replace: '_', regex: false });
    expect(await state()).not.toBe(before);
    expect(await peekUndo(services)).toMatchObject({ label: 'browse.findReplace' });
    await undoLast(services);
    expect(await state()).toBe(before);
  });

  it('rejects an invalid regex, an empty search and bad arguments', async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ find: '(', replace: 'x', regex: true }, 'args.find'],
      [{ find: '', replace: 'x' }, 'args.find'],
      [{ replace: 'x' }, 'args.find'],
      [{ find: 'a' }, 'args.replace'],
      [{ find: 'a', replace: 'b', regex: 'yes' }, 'args.regex'],
      [{ find: 'a', replace: 'b', matchCase: 1 }, 'args.matchCase'],
      [{ find: 'a', replace: 'b', fields: 'Front' }, 'args.fields'],
      [{ find: 'a', replace: 'b', fields: [] }, 'args.fields'],
    ];
    for (const [args, field] of cases) {
      await expect(findReplace([500], args)).rejects.toMatchObject({ code: 'VALIDATION', details: { field } });
    }
    expect(await fields(500)).toEqual(['Haus', 'house <b>Haus</b>']);
  });
});
