// TC-216 (plan IU-041, API-008): notes.update, notes.delete and notes.get.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MethodContext } from '../../../src/worker/rpc/types';
import { methods as undoMethods } from '../../../src/worker/rpc/methods/undo';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';
import { config, deckOn, freshCollection, notetype, seed, servicesFor, snapshot } from '../study/helpers';
import { all, call } from './helpers';

const services = servicesFor('recall-notes-edit');

const undo = () => Promise.resolve(undoMethods.undo?.({}, { services } as MethodContext));

async function addNote(
  name: string,
  fields: string[],
  tags: string[] = [],
): Promise<{ noteId: number; cardIds: number[] }> {
  const mid = (await notetype(services, name)).id;
  return call(services, 'notes.add', { notetypeId: mid, deckId: 30, fields, tags }) as Promise<{
    noteId: number;
    cardIds: number[];
  }>;
}

beforeEach(async () => {
  await freshCollection(services);
  await seed(services, { decks: [deckOn(0, 30, 'Lang', 1)], config: { nextPos: 1 } });
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-216 notes.update', () => {
  it('rewrites fields and tags and recomputes the derived fields', async () => {
    const { noteId } = await addNote('Basic', ['Haus', 'house'], ['de']);
    const before = (await all(services)).notes[0];
    const result = await call(services, 'notes.update', {
      noteId,
      fields: ['<i>42</i>', 'answer'],
      tags: ['Num', 'num', 'x'],
    });
    const note = (await all(services)).notes[0];
    expect(result).toEqual({ cardIds: [expect.any(Number)], cardsAdded: 0, warnings: [] });
    expect(note).toMatchObject({
      id: noteId,
      guid: before?.guid,
      fields: ['<i>42</i>', 'answer'],
      tags: ['Num', 'x'],
      sfld: 42,
    });
    expect(note?.csum).not.toBe(before?.csum);
    expect(note?.searchText).toBe('42\u001fanswer');
  });

  it('adds cards only for templates that became non-empty, at the next position, and never deletes cards', async () => {
    const { noteId, cardIds } = await addNote('Basic (optional reversed card)', ['Haus', 'house', 'y']);
    expect(cardIds).toHaveLength(2);
    // Emptying "Add Reverse" leaves card 2 alone (FR-049).
    await expect(
      call(services, 'notes.update', { noteId, fields: ['Haus', 'house', ''], tags: [] }),
    ).resolves.toMatchObject({
      cardsAdded: 0,
    });
    expect((await all(services)).cards).toHaveLength(2);

    const other = await addNote('Basic (optional reversed card)', ['Baum', 'tree', '']);
    expect(other.cardIds).toHaveLength(1);
    const result = (await call(services, 'notes.update', {
      noteId: other.noteId,
      fields: ['Baum', 'tree', 'y'],
      tags: [],
    })) as {
      cardIds: number[];
      cardsAdded: number;
    };
    expect(result.cardsAdded).toBe(1);
    expect(result.cardIds).toHaveLength(2);
    const added = (await all(services)).cards.find((c) => c.nid === other.noteId && c.ord === 1);
    expect(added).toMatchObject({ did: 30, type: 0, queue: 0, due: 3 });
    expect((await config(services)).nextPos).toBe(4);
  });

  it('adds the cards of new clozes and warns, without deleting, when the clozes are gone (BR-051)', async () => {
    const { noteId } = await addNote('Cloze', ['{{c1::a}}', '']);
    await expect(
      call(services, 'notes.update', { noteId, fields: ['{{c1::a}} {{c3::b}}', ''], tags: [] }),
    ).resolves.toMatchObject({
      cardsAdded: 1,
      warnings: [],
    });
    expect((await all(services)).cards.map((c) => c.ord)).toEqual([0, 2]);
    await expect(call(services, 'notes.update', { noteId, fields: ['plain', ''], tags: [] })).resolves.toMatchObject({
      cardsAdded: 0,
      warnings: ['no cloze found'],
    });
    expect((await all(services)).cards).toHaveLength(2);
    expect((await all(services)).notes[0]?.fields[0]).toBe('plain');
  });

  it('is one undoable command labelled notes.update', async () => {
    const { noteId } = await addNote('Basic (optional reversed card)', ['Baum', 'tree', '']);
    const before = await snapshot(services);
    const nextPos = (await config(services)).nextPos;
    await call(services, 'notes.update', { noteId, fields: ['Baum', 'tree', 'y'], tags: ['t'] });
    await expect(undo()).resolves.toMatchObject({ label: 'notes.update' });
    expect(await snapshot(services)).toEqual(before);
    expect((await config(services)).nextPos).toBe(nextPos);
  });

  it('refuses an empty first field, a wrong field count and an unknown note, writing nothing', async () => {
    const { noteId } = await addNote('Basic', ['Haus', 'house']);
    const before = await snapshot(services);
    await expect(call(services, 'notes.update', { noteId, fields: ['', 'x'], tags: [] })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'fields' },
    });
    await expect(call(services, 'notes.update', { noteId, fields: ['x'], tags: [] })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'fields' },
    });
    await expect(call(services, 'notes.update', { noteId: 999, fields: ['x', 'y'], tags: [] })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await snapshot(services)).toEqual(before);
  });
});

describe('TC-216 notes.delete', () => {
  it('removes the notes and all their cards, keeps the revlog, and undo restores them exactly', async () => {
    const a = await addNote('Basic (and reversed card)', ['Haus', 'house']);
    const b = await addNote('Basic', ['Baum', 'tree']);
    const db = await collectionDb(services);
    await runCommand(db, ['revlog'], services.lock, async (tx) => {
      await createRepo(tx).put('revlog', {
        id: 1_800_000_000_000,
        cid: a.cardIds[0] ?? 0,
        ease: 3,
        ivl: 1,
        lastIvl: 0,
        factor: 2500,
        time: 4000,
        type: 0,
      });
    });
    const before = await snapshot(services);
    await expect(call(services, 'notes.delete', { noteIds: [a.noteId] })).resolves.toEqual({ deleted: 1, cards: 2 });
    const after = await snapshot(services);
    expect((after.notes as Array<{ id: number }>).map((n) => n.id)).toEqual([b.noteId]);
    expect((after.cards as Array<{ nid: number }>).map((c) => c.nid)).toEqual([b.noteId]);
    expect(after.revlog).toEqual(before.revlog);

    await expect(undo()).resolves.toMatchObject({ label: 'notes.delete' });
    expect(await snapshot(services)).toEqual(before);
  });

  it('ignores unknown ids; deleting nothing writes no undo entry', async () => {
    const before = await snapshot(services);
    await expect(call(services, 'notes.delete', { noteIds: [999] })).resolves.toEqual({ deleted: 0, cards: 0 });
    expect(await snapshot(services)).toEqual(before);
    await expect(call(services, 'notes.delete', { noteIds: 'x' })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'noteIds' },
    });
  });
});

describe('TC-216 notes.get', () => {
  it('returns the note with its card ids in ord order', async () => {
    const { noteId, cardIds } = await addNote('Basic (and reversed card)', ['Haus', 'house'], ['de']);
    const result = (await call(services, 'notes.get', { noteId })) as {
      note: { id: number; tags: string[] };
      cardIds: number[];
    };
    expect(result.note).toMatchObject({ id: noteId, fields: ['Haus', 'house'], tags: ['de'] });
    expect(result.cardIds).toEqual(cardIds);
    await expect(call(services, 'notes.get', { noteId: 999 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
