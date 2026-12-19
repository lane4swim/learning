// TC-217 (plan IU-041, API-008): notes.tags (autocomplete) and notes.renameTag.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MethodContext } from '../../../src/worker/rpc/types';
import { methods as undoMethods } from '../../../src/worker/rpc/methods/undo';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { freshCollection, note, notetype, seed, servicesFor, snapshot } from '../study/helpers';
import { all, call } from './helpers';

const services = servicesFor('recall-notes-tags');

beforeEach(async () => {
  await freshCollection(services);
  const mid = (await notetype(services, 'Basic')).id;
  await seed(services, {
    notes: [
      note(1, mid, ['a', '1'], ['Lang::de', 'verb']),
      note(2, mid, ['b', '2'], ['lang::de::nouns', 'marked']),
      note(3, mid, ['c', '3'], ['language', 'Verb']),
      note(4, mid, ['d', '4'], []),
    ],
  });
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-217 notes.tags', () => {
  it('lists distinct tags, case-insensitively, sorted, the first spelling in index order kept', async () => {
    await expect(call(services, 'notes.tags', {})).resolves.toEqual([
      'Lang::de',
      'lang::de::nouns',
      'language',
      'marked',
      'Verb',
    ]);
  });

  it('filters by prefix case-insensitively and honours the limit', async () => {
    await expect(call(services, 'notes.tags', { prefix: 'LANG' })).resolves.toEqual([
      'Lang::de',
      'lang::de::nouns',
      'language',
    ]);
    await expect(call(services, 'notes.tags', { prefix: 'lang', limit: 1 })).resolves.toHaveLength(1);
    await expect(call(services, 'notes.tags', { limit: 0 })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'limit' },
    });
  });
});

describe('TC-217 notes.renameTag', () => {
  it('renames a tag and its children on every note in one undoable command', async () => {
    const before = await snapshot(services);
    await expect(call(services, 'notes.renameTag', { from: 'lang', to: 'Sprache' })).resolves.toEqual({ changed: 2 });
    const tags = new Map((await all(services)).notes.map((n) => [n.id, n.tags]));
    expect(tags.get(1)).toEqual(['Sprache::de', 'verb']);
    expect(tags.get(2)).toEqual(['Sprache::de::nouns', 'marked']);
    expect(tags.get(3)).toEqual(['language', 'Verb']);
    await expect(Promise.resolve(undoMethods.undo?.({}, { services } as MethodContext))).resolves.toMatchObject({
      label: 'notes.renameTag',
    });
    expect(await snapshot(services)).toEqual(before);
  });

  it('refuses empty or multi-word names', async () => {
    await expect(call(services, 'notes.renameTag', { from: '', to: 'x' })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'from' },
    });
    await expect(call(services, 'notes.renameTag', { from: 'verb', to: 'two words' })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'to' },
    });
  });
});
