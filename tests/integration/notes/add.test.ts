// TC-215 (plan IU-041, API-007): notes.add creates the note and its cards, flags duplicates and
// refuses invalid notes without writing anything.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_DECK_ID } from '../../../src/domain/model/stock';
import type { Note } from '../../../src/domain/model/types';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { filteredDeck } from '../../scenarios/queue/fixtures';
import { config, deckOn, freshCollection, notetype, seed, servicesFor, snapshot } from '../study/helpers';
import { all, call, putNotetype } from './helpers';

const services = servicesFor('recall-notes-add');

interface AddResult {
  noteId: number;
  cardIds: number[];
  duplicate: boolean;
}

const add = (params: Record<string, unknown>) => call(services, 'notes.add', params) as Promise<AddResult>;

beforeEach(async () => {
  await freshCollection(services);
  await seed(services, { decks: [deckOn(0, 30, 'Lang', 1), filteredDeck(40, 'Filtered')], config: { nextPos: 7 } });
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-215 notes.add', () => {
  it.each([
    ['Basic', ['Haus', 'house'], [0]],
    ['Basic (and reversed card)', ['Haus', 'house'], [0, 1]],
    ['Basic (optional reversed card)', ['Haus', 'house', ''], [0]],
    ['Basic (optional reversed card)', ['Haus', 'house', 'y'], [0, 1]],
    ['Basic (type in the answer)', ['Haus', 'house'], [0]],
    ['Cloze', ['{{c2::Berlin}} is the capital of {{c1::Germany}}', ''], [0, 1]],
  ])('%s with %j creates cards %j as new cards at the next position', async (name, fields, ords) => {
    const mid = (await notetype(services, name)).id;
    const result = await add({ notetypeId: mid, deckId: 30, fields, tags: ['de', 'De', ' verb '] });
    const { notes, cards } = await all(services);
    expect(notes).toHaveLength(1);
    const note = notes[0] as Note;
    expect(result).toEqual({ noteId: note.id, cardIds: cards.map((c) => c.id), duplicate: false });
    expect(note).toMatchObject({ mid, fields, tags: ['de', 'verb'] });
    expect(note.guid).toMatch(/^.{10}$/);
    // BR-052: the stripped sort field; cloze markers stay, as in Anki.
    expect(note.sfld).toBe(fields[0]);
    expect(note.csum).toBeGreaterThan(0);
    expect(note.searchText).toContain(name === 'Cloze' ? 'berlin' : 'haus');
    expect(cards.map((c) => [c.nid, c.ord, c.did, c.type, c.queue, c.due])).toEqual(
      ords.map((ord) => [note.id, ord, 30, 0, 0, 7]),
    );
    // One position per note, shared by its cards (BR-062 as the import applies it, D-42).
    expect((await config(services)).nextPos).toBe(8);
  });

  it('gives consecutive notes consecutive positions', async () => {
    const mid = (await notetype(services, 'Basic')).id;
    await add({ notetypeId: mid, deckId: 30, fields: ['a', '1'], tags: [] });
    await add({ notetypeId: mid, deckId: 30, fields: ['b', '2'], tags: [] });
    const { cards } = await all(services);
    expect(cards.map((c) => c.due)).toEqual([7, 8]);
    expect((await config(services)).nextPos).toBe(9);
  });

  it('honours a template deck override (BR-050)', async () => {
    const reversed = await notetype(services, 'Basic (and reversed card)');
    const [front, back] = reversed.tmpls;
    if (!front || !back) throw new Error('templates missing');
    await putNotetype(services, { ...reversed, tmpls: [front, { ...back, did: DEFAULT_DECK_ID }] });
    await add({ notetypeId: reversed.id, deckId: 30, fields: ['Haus', 'house'], tags: [] });
    const { cards } = await all(services);
    expect(cards.map((c) => [c.ord, c.did])).toEqual([
      [0, 30],
      [1, DEFAULT_DECK_ID],
    ]);
  });

  it('flags a duplicate (same note type, same stripped first field) and still saves it (FR-048)', async () => {
    const basic = (await notetype(services, 'Basic')).id;
    const reversed = (await notetype(services, 'Basic (and reversed card)')).id;
    await add({ notetypeId: basic, deckId: 30, fields: ['Haus', 'house'], tags: [] });
    await expect(
      add({ notetypeId: basic, deckId: 30, fields: ['<b>Haus</b>', 'home'], tags: [] }),
    ).resolves.toMatchObject({ duplicate: true });
    await expect(add({ notetypeId: reversed, deckId: 30, fields: ['Haus', 'house'], tags: [] })).resolves.toMatchObject(
      {
        duplicate: false,
      },
    );
    await expect(add({ notetypeId: basic, deckId: 30, fields: ['Hause', 'x'], tags: [] })).resolves.toMatchObject({
      duplicate: false,
    });
    expect((await all(services)).notes).toHaveLength(4);
  });

  it('writes one undo entry labelled notes.add; undo removes note and cards and restores nextPos', async () => {
    const { methods: undoMethods } = await import('../../../src/worker/rpc/methods/undo');
    const mid = (await notetype(services, 'Basic')).id;
    const before = await snapshot(services);
    await add({ notetypeId: mid, deckId: 30, fields: ['Haus', 'house'], tags: [] });
    const undo = undoMethods.undo;
    if (!undo) throw new Error('undo missing');
    await expect(Promise.resolve(undo({}, { services } as never))).resolves.toMatchObject({ label: 'notes.add' });
    expect(await snapshot(services)).toEqual(before);
    expect((await config(services)).nextPos).toBe(7);
  });

  it.each([
    ['a cloze note without clozes (BR-051)', 'Cloze', { fields: ['no cloze here', ''] }, 'VALIDATION', 'fields'],
    ['an empty first field (§10.5)', 'Basic', { fields: [' <br> ', 'x'] }, 'VALIDATION', 'fields'],
    [
      'a note that creates no cards',
      'Basic (optional reversed card)',
      { fields: ['x', '', ''], tmplEmpty: true },
      'VALIDATION',
      'fields',
    ],
    ['the wrong number of fields', 'Basic', { fields: ['x'] }, 'VALIDATION', 'fields'],
    ['an unknown note type', null, { fields: ['x', 'y'] }, 'NOT_FOUND', undefined],
    ['an unknown deck', 'Basic', { fields: ['x', 'y'], deckId: 999 }, 'NOT_FOUND', undefined],
    ['a filtered target deck', 'Basic', { fields: ['x', 'y'], deckId: 40 }, 'VALIDATION', 'deckId'],
    ['tags that are not strings', 'Basic', { fields: ['x', 'y'], tags: [1] }, 'VALIDATION', 'tags'],
  ])('refuses %s and writes nothing', async (_label, name, change, code, field) => {
    const mid = name === null ? 123456 : (await notetype(services, name)).id;
    if ('tmplEmpty' in change) {
      // The optional reversed type with an empty Front template field still makes card 1, so make
      // the front depend on a field that stays empty.
      const nt = await notetype(services, 'Basic (optional reversed card)');
      const [front, back] = nt.tmpls;
      if (!front || !back) throw new Error('templates missing');
      await putNotetype(services, { ...nt, tmpls: [{ ...front, qfmt: '{{Back}}' }, back] });
    }
    const before = await snapshot(services);
    const params = { notetypeId: mid, deckId: 30, tags: [], ...change };
    delete (params as Record<string, unknown>).tmplEmpty;
    const error = await add(params).catch((e: unknown) => e);
    expect(error).toMatchObject({ code });
    if (field) expect(error).toMatchObject({ details: { field } });
    expect(await snapshot(services)).toEqual(before);
  });

  it('validates the parameter shapes', async () => {
    await expect(add({ notetypeId: 'x', deckId: 30, fields: [], tags: [] })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'notetypeId' },
    });
    await expect(add({ notetypeId: 1, deckId: 30, fields: 'x', tags: [] })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'fields' },
    });
  });
});
