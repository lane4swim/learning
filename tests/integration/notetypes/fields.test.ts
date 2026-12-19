// TC-221 (plan IU-043, FR-037, FR-038): adding, renaming, reordering and deleting fields rewrites
// the notes and the template references in one command; the sort field follows its field.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Notetype } from '../../../src/domain/model/types';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { freshCollection, servicesFor, snapshot } from '../study/helpers';
import { addNote, call, noteOf, records, stockType } from './helpers';

const services = servicesFor('recall-notetypes-fields');

let basic: Notetype;
let noteA = 0;
let noteB = 0;

beforeEach(async () => {
  await freshCollection(services);
  const stock = await stockType(services, 'Basic');
  const [card] = stock.tmpls;
  if (!card) throw new Error('template missing');
  // A custom type whose templates use every reference form.
  basic = await call<Notetype>(services, 'notetypes.clone', { notetypeId: stock.id, name: 'Vocab' });
  basic = {
    ...basic,
    tmpls: [
      {
        ...card,
        qfmt: '{{Front}}{{#Front}}!{{/Front}}{{^Back}}?{{/Back}}{{type:Back}}',
        afmt: '{{FrontSide}}<hr>{{Back}}',
        bqfmt: '{{Front}}',
        bafmt: '{{text:Back}}',
      },
    ],
  };
  await call(services, 'notetypes.save', { notetype: basic });
  basic = await call<Notetype>(services, 'notetypes.get', { notetypeId: basic.id });
  noteA = await addNote(services, basic.id, ['<b>Haus</b>', 'house']);
  noteB = await addNote(services, basic.id, ['Baum', 'tree']);
});
afterEach(() => {
  closeCollectionDb();
});

const field = (nt: Notetype, ord: number) => {
  const f = nt.flds.find((x) => x.ord === ord);
  if (!f) throw new Error(`field ${String(ord)} missing`);
  return f;
};

describe('TC-221 field changes', () => {
  it('renames a field in all four template formats and keeps the notes', async () => {
    const result = await call(services, 'notetypes.save', {
      notetype: { ...basic, flds: [field(basic, 0), { ...field(basic, 1), name: 'Meaning' }] },
    });
    expect(result).toEqual({ schemaChanged: false, cardsAdded: 0 });
    const saved = await call<Notetype>(services, 'notetypes.get', { notetypeId: basic.id });
    expect(saved.flds.map((f) => [f.name, f.ord])).toEqual([
      ['Front', 0],
      ['Meaning', 1],
    ]);
    expect(saved.tmpls[0]).toMatchObject({
      qfmt: '{{Front}}{{#Front}}!{{/Front}}{{^Meaning}}?{{/Meaning}}{{type:Meaning}}',
      afmt: '{{FrontSide}}<hr>{{Meaning}}',
      bqfmt: '{{Front}}',
      bafmt: '{{text:Meaning}}',
    });
    expect((await noteOf(services, noteA)).fields).toEqual(['<b>Haus</b>', 'house']);
  });

  it('adds a field: every note gets an empty value', async () => {
    const result = await call(services, 'notetypes.save', {
      notetype: { ...basic, flds: [...basic.flds, { ...field(basic, 1), name: 'Example', ord: null }] },
    });
    expect(result).toEqual({ schemaChanged: true, cardsAdded: 0 });
    expect((await noteOf(services, noteA)).fields).toEqual(['<b>Haus</b>', 'house', '']);
    const saved = await call<Notetype>(services, 'notetypes.get', { notetypeId: basic.id });
    expect(saved.flds.map((f) => [f.name, f.ord])).toEqual([
      ['Front', 0],
      ['Back', 1],
      ['Example', 2],
    ]);
  });

  it('reorders fields: note values move with their field, the sort field follows it and derived fields are recomputed', async () => {
    const before = await noteOf(services, noteA);
    await call(services, 'notetypes.save', {
      notetype: { ...basic, sortf: 1, flds: [field(basic, 1), field(basic, 0)] },
    });
    const note = await noteOf(services, noteA);
    expect(note.fields).toEqual(['house', '<b>Haus</b>']);
    const saved = await call<Notetype>(services, 'notetypes.get', { notetypeId: basic.id });
    expect(saved.sortf).toBe(1);
    expect(note.sfld).toBe('Haus');
    // csum is the checksum of the first field (BR-061), now "house".
    expect(note.csum).not.toBe(before.csum);
    expect(note.searchText).toBe('house\u001fhaus');
    expect(saved.tmpls[0]?.qfmt).toBe(basic.tmpls[0]?.qfmt);
  });

  it('deletes a field: its values go, references are removed, sections keep their content, the sort field falls back to 0', async () => {
    const withExtra = { ...basic, flds: [...basic.flds, { ...field(basic, 1), name: 'Extra', ord: null }] };
    await call(services, 'notetypes.save', { notetype: withExtra });
    let current = await call<Notetype>(services, 'notetypes.get', { notetypeId: basic.id });
    await call(services, 'notetypes.save', {
      notetype: { ...current, sortf: 1, flds: [field(current, 0), field(current, 1)].map((f) => f) },
    });
    current = await call<Notetype>(services, 'notetypes.get', { notetypeId: basic.id });
    const result = await call(services, 'notetypes.save', {
      notetype: { ...current, sortf: 0, flds: [field(current, 0)] },
    });
    expect(result).toEqual({ schemaChanged: true, cardsAdded: 0 });
    const saved = await call<Notetype>(services, 'notetypes.get', { notetypeId: basic.id });
    expect(saved.tmpls[0]).toMatchObject({
      qfmt: '{{Front}}{{#Front}}!{{/Front}}?',
      afmt: '{{FrontSide}}<hr>',
      bafmt: '',
    });
    expect((await noteOf(services, noteB)).fields).toEqual(['Baum']);
    expect((await records(services)).cards.filter((c) => c.nid === noteB)).toHaveLength(1);
  });

  it('refuses invalid field lists and writes nothing', async () => {
    const before = await snapshot(services);
    const cases: Array<[Notetype['flds'], string]> = [
      [[], 'flds'],
      [[field(basic, 0), { ...field(basic, 1), name: 'front' }], 'flds'],
      [[field(basic, 0), { ...field(basic, 1), name: 'a:b' }], 'flds'],
      [[field(basic, 0), { ...field(basic, 1), name: ' ' }], 'flds'],
      [[field(basic, 0), field(basic, 0)], 'flds'],
      [[field(basic, 0), { ...field(basic, 1), ord: 7 }], 'flds'],
    ];
    for (const [flds, fieldName] of cases) {
      await expect(call(services, 'notetypes.save', { notetype: { ...basic, flds } })).rejects.toMatchObject({
        code: 'VALIDATION',
        details: { field: fieldName },
      });
    }
    await expect(call(services, 'notetypes.save', { notetype: { ...basic, sortf: 5 } })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'sortf' },
    });
    expect(await snapshot(services)).toEqual(before);
  });
});
