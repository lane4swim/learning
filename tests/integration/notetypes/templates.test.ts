// TC-222 (plan IU-043, FR-039, FR-042, BR-050): adding a template generates cards, reordering
// remaps ords, deleting removes cards unless a note would be left without cards, broken templates
// are refused with TEMPLATE_ERROR.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Notetype, NotetypeTemplate } from '../../../src/domain/model/types';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { config, deckOn, freshCollection, seed, servicesFor, snapshot } from '../study/helpers';
import { addNote, call, cardsOf, stockType } from './helpers';

const services = servicesFor('recall-notetypes-templates');

let nt: Notetype;
let full = 0;
let partial = 0;

const tmpl = (t: Notetype, ord: number): NotetypeTemplate => {
  const found = t.tmpls.find((x) => x.ord === ord);
  if (!found) throw new Error(`template ${String(ord)} missing`);
  return found;
};

beforeEach(async () => {
  await freshCollection(services);
  await seed(services, { decks: [deckOn(0, 30, 'Lang', 1), deckOn(0, 31, 'Other', 1)] });
  const optional = await stockType(services, 'Basic (optional reversed card)');
  nt = await call<Notetype>(services, 'notetypes.clone', { notetypeId: optional.id, name: 'Words' });
  full = await addNote(services, nt.id, ['Haus', 'house', 'y'], 30);
  partial = await addNote(services, nt.id, ['Baum', 'tree', ''], 30);
});
afterEach(() => {
  closeCollectionDb();
});

const getNt = () => call<Notetype>(services, 'notetypes.get', { notetypeId: nt.id });

describe('TC-222 template changes', () => {
  it('adding a template generates cards for notes whose front is non-empty (BR-050), at the next positions', async () => {
    const nextPos = (await config(services)).nextPos;
    const extra = {
      ...tmpl(nt, 0),
      name: 'Spelling',
      ord: null,
      qfmt: '{{#Add Reverse}}{{Back}}?{{/Add Reverse}}',
      afmt: '{{Front}}',
    };
    const result = await call(services, 'notetypes.save', { notetype: { ...nt, tmpls: [...nt.tmpls, extra] } });
    expect(result).toEqual({ schemaChanged: true, cardsAdded: 1 });
    const cards = await cardsOf(services, full);
    expect(cards.map((c) => [c.ord, c.did, c.type, c.due])).toEqual([
      [0, 30, 0, cards[0]?.due],
      [1, 30, 0, cards[1]?.due],
      [2, 30, 0, nextPos],
    ]);
    expect((await cardsOf(services, partial)).map((c) => c.ord)).toEqual([0]);
    expect((await config(services)).nextPos).toBe(nextPos + 1);
  });

  it('honours the template deck override (FR-042)', async () => {
    const extra = { ...tmpl(nt, 0), name: 'Copy', ord: null, did: 31 };
    await call(services, 'notetypes.save', { notetype: { ...nt, tmpls: [...nt.tmpls, extra] } });
    expect((await cardsOf(services, partial)).map((c) => [c.ord, c.did])).toEqual([
      [0, 30],
      [2, 31],
    ]);
  });

  it('a template text change that makes a front non-empty adds cards and keeps schemaChanged false', async () => {
    const result = await call(services, 'notetypes.save', {
      notetype: { ...nt, tmpls: [tmpl(nt, 0), { ...tmpl(nt, 1), qfmt: '{{Back}}' }] },
    });
    expect(result).toEqual({ schemaChanged: false, cardsAdded: 1 });
    expect((await cardsOf(services, partial)).map((c) => c.ord)).toEqual([0, 1]);
  });

  it('reordering templates remaps card ords', async () => {
    const before = await cardsOf(services, full);
    const result = await call(services, 'notetypes.save', { notetype: { ...nt, tmpls: [tmpl(nt, 1), tmpl(nt, 0)] } });
    expect(result).toEqual({ schemaChanged: true, cardsAdded: 0 });
    const after = await cardsOf(services, full);
    expect(after.map((c) => [c.id, c.ord])).toEqual([
      [before[1]?.id, 0],
      [before[0]?.id, 1],
    ]);
    expect((await cardsOf(services, partial)).map((c) => c.ord)).toEqual([1]);
    expect((await getNt()).tmpls.map((t) => [t.name, t.ord])).toEqual([
      ['Card 2', 0],
      ['Card 1', 1],
    ]);
  });

  it('deleting a template removes its cards; a deletion that would leave a note without cards is refused', async () => {
    const before = await snapshot(services);
    await expect(call(services, 'notetypes.save', { notetype: { ...nt, tmpls: [tmpl(nt, 1)] } })).rejects.toMatchObject(
      {
        code: 'VALIDATION',
        details: { field: 'tmpls', reason: 'noteWithoutCards' },
      },
    );
    expect(await snapshot(services)).toEqual(before);

    const result = await call(services, 'notetypes.save', { notetype: { ...nt, tmpls: [tmpl(nt, 0)] } });
    expect(result).toEqual({ schemaChanged: true, cardsAdded: 0 });
    expect((await cardsOf(services, full)).map((c) => c.ord)).toEqual([0]);
  });

  it.each([
    ['front', { qfmt: '{{#Front}}x' }],
    ['back', { afmt: '{{/Back}}' }],
  ])('refuses a template that does not parse (%s) with TEMPLATE_ERROR', async (side, change) => {
    const before = await snapshot(services);
    const error = await call(services, 'notetypes.save', {
      notetype: { ...nt, tmpls: [{ ...tmpl(nt, 0), ...change }, tmpl(nt, 1)] },
    }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'TEMPLATE_ERROR', details: { template: 'Card 1', side } });
    expect(await snapshot(services)).toEqual(before);
  });

  it('refuses template changes on a cloze type and duplicate or empty template names', async () => {
    const cloze = await stockType(services, 'Cloze');
    const [only] = cloze.tmpls;
    if (!only) throw new Error('template missing');
    await expect(
      call(services, 'notetypes.save', { notetype: { ...cloze, tmpls: [only, { ...only, name: 'Two', ord: null }] } }),
    ).rejects.toMatchObject({ code: 'VALIDATION', details: { field: 'tmpls' } });
    await expect(
      call(services, 'notetypes.save', {
        notetype: { ...nt, tmpls: [tmpl(nt, 0), { ...tmpl(nt, 1), name: 'card 1' }] },
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION', details: { field: 'tmpls' } });
    await expect(call(services, 'notetypes.save', { notetype: { ...nt, tmpls: [] } })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'tmpls' },
    });
  });
});
