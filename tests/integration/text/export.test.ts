// TC-174 (BR-064, FR-023): a collection exported as TSV re-imports into an empty collection with
// identical fields, tags, note types and decks. Plan IU-010.
import { afterEach, describe, expect, it } from 'vitest';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import {
  contextFor,
  fixtureFile,
  freshCollection,
  idOfDeck,
  idOfNotetype,
  readable,
  runExport,
  runImport,
  snapshot,
  textFile,
  type ReadableNote,
} from './helpers';

afterEach(() => {
  closeCollectionDb();
});

/** What TC-174 compares: everything but positions. */
const content = (notes: ReadableNote[]) =>
  notes.map((n) => ({ ...n, cards: n.cards.map(({ ord, deck }) => ({ ord, deck })) }));

async function populated(name: string) {
  const services = await freshCollection(name);
  const ctx = contextFor(services);
  await runImport(ctx, fixtureFile('anki-notes-all-headers.txt'), {});
  const snap = await snapshot(services);
  await runImport(ctx, textFile('#html:true\n"tab\there"\t"quote "" and\nnewline"\n#hash first\t<img src="a.png">\n'), {
    notetypeId: idOfNotetype(snap, 'Basic (and reversed card)'),
    deckId: idOfDeck(snap, 'Science'),
  });
  await runImport(ctx, textFile('typed\tanswer\n'), {
    notetypeId: idOfNotetype(snap, 'Basic (type in the answer)'),
    deckId: idOfDeck(snap, 'Default'),
  });
  return services;
}

describe('TC-174 TSV export round trip', () => {
  it('re-imports into an empty collection with identical fields, tags, note types and decks', async () => {
    const source = await populated('recall-tc174-source');
    const exported = await runExport(contextFor(source));
    const original = await snapshot(source);
    expect(exported.fileName).toMatch(/^recall-notes-\d{4}-\d{2}-\d{2}\.txt$/);
    const text = await exported.blob.text();
    expect(text.startsWith('#separator:tab\n#html:true\n#guid column:1\n#notetype column:2\n#deck column:3\n')).toBe(
      true,
    );
    expect(text.split('\n').filter((l) => l.startsWith('#tags column:'))).toEqual(['#tags column:6']);
    for (const note of original.notes) expect(text).toContain(note.guid);
    closeCollectionDb();

    const target = await freshCollection('recall-tc174-target');
    const report = await runImport(contextFor(target), textFile(text, exported.fileName), {});
    expect(report.counts).toMatchObject({ added: original.notes.length, skipped: 0 });
    const copy = await snapshot(target);
    expect(content(readable(copy))).toEqual(content(readable(original)));
    expect(copy.decks.map((d) => d.name).sort()).toEqual(original.decks.map((d) => d.name).sort());
  });

  it('without optional columns and HTML: one note type, stripped fields, media names kept', async () => {
    const services = await freshCollection('recall-tc174-plain');
    const snap = await snapshot(services);
    const ctx = contextFor(services);
    await runImport(ctx, textFile('#html:true\n<b>bold</b> &amp; <img src="cat.jpg">\tback\n'), {
      notetypeId: idOfNotetype(snap, 'Basic'),
      deckId: idOfDeck(snap, 'Default'),
    });
    const exported = await runExport(ctx, { html: false, guid: false, notetype: false, deck: false });
    expect(await exported.blob.text()).toBe('#separator:tab\n#html:false\n#tags column:3\nbold & cat.jpg\tback\t\n');
  });

  it('an empty collection exports the headers only', async () => {
    const services = await freshCollection('recall-tc174-empty');
    const empty = await runExport(contextFor(services));
    expect(await empty.blob.text()).toBe(
      '#separator:tab\n#html:true\n#guid column:1\n#notetype column:2\n#deck column:3\n#tags column:4\n',
    );
  });

  it('rejects unknown options', async () => {
    const services = await freshCollection('recall-tc174-validation');
    const ctx = contextFor(services);
    const error = (await runExport(ctx, { html: 'no' }).catch((e: unknown) => e)) as { code: string };
    expect(error.code).toBe('VALIDATION');
  });
});
