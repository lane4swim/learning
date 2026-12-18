// TC-193 (AC-IU-040-2, FR-026, FR-028, §10.5): create, rename (also moving by renaming the "::"
// path), reparent, collapse and delete decks. Invalid names fail with VALIDATION and say why.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, CollectionConfig, Deck, Note } from '../../../src/domain/model/types';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { card, deck, filteredDeck } from '../../scenarios/queue/fixtures';
import { all, caller, freshCollection, NOW, seed, servicesFor } from './helpers';

const services = servicesFor('recall-decks-commands');
const call = caller(services);

beforeEach(async () => {
  await freshCollection(services);
});

afterEach(() => {
  closeCollectionDb();
});

async function names(): Promise<string[]> {
  return (await all(services, 'decks')).map((d) => d.name).sort();
}

function note(id: number): Note {
  return {
    id,
    guid: `g${String(id)}`,
    mid: 1,
    mod: 0,
    tags: [],
    flds: ['front', 'back'],
    sfld: 'front',
    csum: 1,
    searchText: 'front back',
  } as unknown as Note;
}

describe('TC-193 deck commands', () => {
  it('creates a deck with the default preset and a unique lower-case key', async () => {
    const created = await call<Deck>('decks.create', { name: '  Spanish  ' });
    expect(created).toMatchObject({ name: 'Spanish', nameKey: 'spanish', dyn: 0, conf: 1, collapsed: false });
    expect(created.id).toBeGreaterThan(1);
    expect(await names()).toEqual(['Default', 'Spanish']);
  });

  it('creates missing parent decks, as Anki does', async () => {
    await call('decks.create', { name: 'Languages::German::Verbs' });
    expect(await names()).toEqual(['Default', 'Languages', 'Languages::German', 'Languages::German::Verbs']);
  });

  it.each<[string, string, string]>([
    ['empty', '', 'empty'],
    ['only spaces', '   ', 'empty'],
    ['an empty level', 'A::::B', 'emptyLevel'],
    ['a trailing separator', 'A::', 'emptyLevel'],
    ['a space before a separator', 'A ::B', 'spaces'],
    ['a space after a separator', 'A:: B', 'spaces'],
    ['a duplicate (case-insensitive)', 'default', 'duplicate'],
  ])('refuses %s with VALIDATION', async (_why, name, reason) => {
    await expect(call('decks.create', { name })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'name', reason },
    });
    expect(await names()).toEqual(['Default']);
  });

  it('refuses a subdeck of a filtered deck', async () => {
    await seed(services, { decks: [filteredDeck(30, 'Filtered')] });
    await expect(call('decks.create', { name: 'filtered::x' })).rejects.toMatchObject({
      details: { reason: 'filteredParent' },
    });
  });

  it('renames a deck and all its subdecks; moving is renaming the path', async () => {
    const german = await call<Deck>('decks.create', { name: 'German' });
    await call('decks.create', { name: 'German::Verbs' });
    const renamed = await call<Deck>('decks.rename', { id: german.id, name: 'Languages::Deutsch' });
    expect(renamed).toMatchObject({ id: german.id, name: 'Languages::Deutsch', nameKey: 'languages::deutsch' });
    expect(await names()).toEqual(['Default', 'Languages', 'Languages::Deutsch', 'Languages::Deutsch::Verbs']);
  });

  it('allows changing only the case of a name', async () => {
    const spanish = await call<Deck>('decks.create', { name: 'spanish' });
    await expect(call('decks.rename', { id: spanish.id, name: 'Spanish' })).resolves.toMatchObject({ name: 'Spanish' });
  });

  it('refuses a rename onto another deck, into its own subdeck, or with a bad name', async () => {
    const a = await call<Deck>('decks.create', { name: 'A' });
    await call('decks.create', { name: 'A::B' });
    await call('decks.create', { name: 'C' });
    await expect(call('decks.rename', { id: a.id, name: 'c' })).rejects.toMatchObject({
      details: { reason: 'duplicate' },
    });
    await expect(call('decks.rename', { id: a.id, name: 'A::B::A' })).rejects.toMatchObject({
      details: { reason: 'ownSubdeck' },
    });
    await expect(call('decks.rename', { id: a.id, name: 'A :: x' })).rejects.toMatchObject({
      details: { reason: 'spaces' },
    });
    await expect(call('decks.rename', { id: 999, name: 'X' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await names()).toEqual(['A', 'A::B', 'C', 'Default']);
  });

  it('refuses a rename whose subdeck would collide with an existing deck', async () => {
    const a = await call<Deck>('decks.create', { name: 'A::X' });
    await call('decks.create', { name: 'B::X' });
    const parentA = (await all(services, 'decks')).find((d) => d.name === 'A');
    await expect(call('decks.rename', { id: parentA?.id, name: 'B' })).rejects.toMatchObject({
      details: { reason: 'duplicate' },
    });
    expect(a.name).toBe('A::X');
  });

  it('reparents a deck under another deck or to the top level', async () => {
    const verbs = await call<Deck>('decks.create', { name: 'German::Verbs' });
    const lang = await call<Deck>('decks.create', { name: 'Languages' });
    await expect(call('decks.reparent', { id: verbs.id, parentId: lang.id })).resolves.toMatchObject({
      name: 'Languages::Verbs',
    });
    await expect(call('decks.reparent', { id: verbs.id, parentId: null })).resolves.toMatchObject({ name: 'Verbs' });
  });

  it('stores the collapse state on the deck (FR-028)', async () => {
    const d = await call<Deck>('decks.create', { name: 'A' });
    await call('decks.setCollapsed', { id: d.id, collapsed: true });
    expect((await all(services, 'decks')).find((x) => x.id === d.id)?.collapsed).toBe(true);
    await expect(call('decks.setCollapsed', { id: d.id, collapsed: 'yes' })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  describe('delete', () => {
    beforeEach(async () => {
      const decks = [deck(10, 'Lang'), deck(11, 'Lang::German'), deck(20, 'Other'), filteredDeck(30, 'Filtered')];
      const cards: Card[] = [
        card(1, 10, 'new', 1, { nid: 100 }),
        card(2, 11, 'review', 5, { nid: 101 }),
        card(3, 11, 'new', 2, { nid: 102, ord: 0 }),
        card(4, 20, 'new', 3, { nid: 102, ord: 1 }), // same note as card 3, other deck
        card(5, 30, 'review', 5, { nid: 103, odid: 11, odue: 9 }), // home deck is deleted
        card(6, 30, 'review', 5, { nid: 104, odid: 20, odue: 9 }), // stays
        card(7, 1, 'new', 4, { nid: 105 }),
      ];
      await seed(services, { decks, cards, notes: [100, 101, 102, 103, 104, 105].map(note) });
    });

    it('reports the cards and decks it would delete', async () => {
      await expect(call('decks.deleteInfo', { id: 10 })).resolves.toEqual({ cards: 4, decks: 2 });
      await expect(call('decks.deleteInfo', { id: 20 })).resolves.toEqual({ cards: 2, decks: 1 });
    });

    it('deletes the deck, its subdecks, their cards and the notes left without cards', async () => {
      await expect(call('decks.delete', { id: 10 })).resolves.toEqual({ cards: 4, decks: 2 });
      expect(await names()).toEqual(['Default', 'Filtered', 'Other']);
      expect((await all(services, 'cards')).map((c) => c.id).sort()).toEqual([4, 6, 7]);
      expect((await all(services, 'notes')).map((n) => n.id).sort()).toEqual([102, 104, 105]);
    });

    it('returns the cards of a deleted filtered deck to their home decks', async () => {
      await expect(call('decks.delete', { id: 30 })).resolves.toEqual({ cards: 0, decks: 1 });
      const cards = new Map((await all(services, 'cards')).map((c) => [c.id, c]));
      expect(cards.get(5)).toMatchObject({ did: 11, odid: 0, odue: 0, due: 9, queue: 2 });
      expect(cards.get(6)).toMatchObject({ did: 20, odid: 0, due: 9 });
    });

    it('keeps the Default deck (id 1): its cards go, it is renamed back to "Default"', async () => {
      await call('decks.rename', { id: 1, name: 'Main' });
      await call('decks.create', { name: 'Main::Sub' });
      await expect(call('decks.delete', { id: 1 })).resolves.toEqual({ cards: 1, decks: 1 });
      expect(await names()).toEqual(['Default', 'Filtered', 'Lang', 'Lang::German', 'Other']);
      expect((await all(services, 'cards')).some((c) => c.id === 7)).toBe(false);
    });

    it('moves the current deck back to Default when it is deleted', async () => {
      const db = await collectionDb(services);
      const config = ((await db.get('meta', 'config')) as { value: CollectionConfig }).value;
      await db.put('meta', { key: 'config', value: { ...config, curDeck: 11 } });
      await call('decks.delete', { id: 10 });
      const after = ((await db.get('meta', 'config')) as { value: CollectionConfig }).value;
      expect(after.curDeck).toBe(1);
    });

    it('refuses an unknown deck', async () => {
      await expect(call('decks.delete', { id: 999 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(call('decks.delete', {})).rejects.toMatchObject({ code: 'VALIDATION' });
    });
  });

  it('stamps mod on changed decks', async () => {
    const d = await call<Deck>('decks.create', { name: 'A' });
    expect(d.mod).toBeGreaterThan(0);
    expect(NOW).toBeGreaterThan(0);
  });
});
