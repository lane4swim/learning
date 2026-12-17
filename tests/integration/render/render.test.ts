// TC-141: render.card returns a RenderedCard (API-015, §9.2) from a stored card or a note draft
// (FR-056…FR-060, AC-IU-030-6); plan IU-030.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, Note, Notetype } from '../../../src/domain/model/types';
import { methods } from '../../../src/worker/rpc/methods/render';
import type { MethodContext, WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb, openCollection } from '../../../src/worker/services/collection';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';

const NAME = 'recall-tc141';
const services = {
  lock: { state: 'writer', assertWriter: () => undefined },
  activeDatabase: NAME,
} as unknown as WorkerServices;
const ctx: MethodContext = {
  services,
  signal: new AbortController().signal,
  progress: () => undefined,
  throwIfCancelled: () => undefined,
};

function call(params: unknown): Promise<unknown> {
  const method = methods['render.card'];
  if (!method) throw new Error('render.card is not registered');
  return Promise.resolve().then(() => method(params, ctx));
}

let typeIn: Notetype;
let broken: Notetype;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  (await prepareCollection(NAME)).close();
  await openCollection(services, { now: () => 1_800_000_000_000, timezoneOffset: () => 0, randomUUID: () => 'id' });
  const db = await collectionDb(services);
  const notetypes = (await db.getAll('notetypes')) as Notetype[];
  const found = notetypes.find((n) => n.name === 'Basic (type in the answer)');
  if (!found) throw new Error('stock note type missing');
  typeIn = found;
  const first = found.tmpls[0];
  if (!first) throw new Error('stock template missing');
  broken = { ...found, id: 4242, name: 'Broken', tmpls: [{ ...first, qfmt: '{{#Front}}open' }] };
  const note: Note = {
    id: 100,
    guid: 'g100',
    mid: typeIn.id,
    mod: 0,
    tags: ['geo'],
    fields: ['Capital of France? [sound:a.mp3]', 'Paris [sound:b.mp3]'],
    sfld: 'Capital of France?',
    csum: 1,
    searchText: '',
  };
  const card: Card = {
    id: 200,
    nid: 100,
    did: 1,
    ord: 0,
    mod: 0,
    type: 0,
    queue: 0,
    due: 1,
    ivl: 0,
    factor: 0,
    reps: 0,
    lapses: 0,
    left: 0,
    odue: 0,
    odid: 0,
    flags: 0,
  };
  await runCommand(db, ['notes', 'cards', 'notetypes'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    await repo.put('notetypes', broken);
    await repo.put('notes', note);
    await repo.put('notes', { ...note, id: 101, guid: 'g101', mid: broken.id });
    await repo.put('cards', card);
    await repo.put('cards', { ...card, id: 201, nid: 101 });
  });
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-141 render.card (API-015)', () => {
  it('front: html with the type-answer slot, audio, css and classes', async () => {
    expect(await call({ cardId: 200, side: 'front' })).toEqual({
      cardId: 200,
      side: 'front',
      html: 'Capital of France? [sound:a.mp3]<br>[[type:Back]]',
      css: typeIn.css,
      bodyClasses: ['card', 'card1'],
      audio: ['a.mp3'],
      typeAnswer: {},
    });
  });

  it('back: the comparison of the typed answer and the back audio', async () => {
    expect(await call({ cardId: 200, side: 'back', typed: 'Paris' })).toEqual({
      cardId: 200,
      side: 'back',
      html: 'Capital of France? [sound:a.mp3]<hr id=answer><code id="typeans"><span class="typeGood">Paris</span></code>',
      css: typeIn.css,
      bodyClasses: ['card', 'card1'],
      audio: ['a.mp3'],
      typeAnswer: { expected: 'Paris', comparison: '<code id="typeans"><span class="typeGood">Paris</span></code>' },
    });
  });

  it('renders a note draft that is not stored yet', async () => {
    const result = await call({
      noteDraft: { mid: typeIn.id, fields: ['Draft', 'Back'], tags: [] },
      ord: 0,
      side: 'front',
    });
    expect(result).toMatchObject({
      cardId: null,
      side: 'front',
      html: 'Draft<br>[[type:Back]]',
      bodyClasses: ['card', 'card1'],
    });
  });

  it('a template error is TEMPLATE_ERROR with the position', async () => {
    await expect(call({ cardId: 201, side: 'front' })).rejects.toMatchObject({
      code: 'TEMPLATE_ERROR',
      details: { position: 0, side: 'front', template: 'Card 1' },
    });
  });

  it('NOT_FOUND and VALIDATION', async () => {
    await expect(call({ cardId: 999, side: 'front' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call({ noteDraft: { mid: 1, fields: [] }, ord: 0, side: 'front' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    for (const bad of [
      {},
      { cardId: 200 },
      { cardId: 200, side: 'middle' },
      { cardId: 'x', side: 'front' },
      { noteDraft: { mid: typeIn.id, fields: 'x' }, ord: 0, side: 'front' },
    ]) {
      await expect(call(bad)).rejects.toMatchObject({ code: 'VALIDATION' });
    }
  });
});
