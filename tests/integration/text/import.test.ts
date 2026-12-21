// TC-047, TC-170, TC-171, TC-173: CSV/TSV import through import.inspect / import.run (FR-022,
// FR-017, BR-060…BR-062, WF-07, spec §8.6). Plan IU-010.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CollectionConfig } from '../../../src/domain/model/types';
import type { WorkerServices } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import {
  contextFor,
  fixtureFile,
  freshCollection,
  idOfDeck,
  idOfNotetype,
  inspect,
  readable,
  runImport,
  snapshot,
  textFile,
  textFixtures,
} from './helpers';

afterEach(() => {
  closeCollectionDb();
});

async function basicOptions(services: WorkerServices, extra: Record<string, unknown> = {}) {
  const snap = await snapshot(services);
  return { notetypeId: idOfNotetype(snap, 'Basic'), deckId: idOfDeck(snap, 'Default'), ...extra };
}

describe('TC-047 DS-01 text fixtures import with their # headers', () => {
  it.each(textFixtures())('%s', async (name, expected) => {
    const services = await freshCollection(`recall-tc047-${name}`);
    const ctx = contextFor(services);
    const file = fixtureFile(name);

    const inspected = await inspect(ctx, file);
    const { previewRows, ...detected } = expected.detected;
    expect(inspected).toMatchObject({ kind: 'text', ...detected });
    expect(inspected.preview).toHaveLength(previewRows);

    const before = await snapshot(services);
    const { notetype, deck, ...options } = expected.options;
    const report = await runImport(ctx, file, {
      ...options,
      ...(notetype === undefined ? {} : { notetypeId: idOfNotetype(before, notetype) }),
      ...(deck === undefined ? {} : { deckId: idOfDeck(before, deck) }),
    });
    expect(report.counts).toEqual(expected.report);
    expect(report.skipped).toEqual([]);

    const after = await snapshot(services);
    expect(after.decks.map((d) => d.name).sort()).toEqual(expected.decks);
    expect(readable(after)).toEqual(expected.notes);
    for (const note of after.notes) {
      expect(note.searchText).not.toBe('');
      expect(note.guid).toHaveLength(10);
    }
    expect(after.config.nextPos).toBe(1 + expected.notes.length);
    expect(ctx.events.some((e) => e.phase === 'import.write')).toBe(true);
  });

  it('inspect shows at most 10 preview rows of a long file', async () => {
    const services = await freshCollection('recall-tc047-preview');
    const rows = Array.from({ length: 50 }, (_, i) => `q${String(i)}\ta${String(i)}`).join('\n');
    const result = await inspect(contextFor(services), textFile(rows));
    expect(result).toMatchObject({ separator: '\t', columns: 2, counts: { rows: 50 }, truncated: false });
    expect(result.preview).toEqual(Array.from({ length: 10 }, (_, i) => [`q${String(i)}`, `a${String(i)}`]));
  });

  it('inspect reads only the first 64 kB and says so', async () => {
    const services = await freshCollection('recall-tc047-window');
    const rows = Array.from({ length: 20_000 }, (_, i) => `question ${String(i)},answer ${String(i)}`).join('\n');
    const result = await inspect(contextFor(services), textFile(rows, 'big.csv'));
    expect(result).toMatchObject({ separator: ',', truncated: true });
    expect((result.counts as { rows: number }).rows).toBeLessThan(20_000);
  });

  it('a header warning reaches the report', async () => {
    const services = await freshCollection('recall-tc047-warning');
    const report = await runImport(
      contextFor(services),
      textFile('#match scope:notetype\nfront\tback\n'),
      await basicOptions(services),
    );
    expect(report.counts.added).toBe(1);
    expect(report.warnings).toEqual([{ line: 1, code: 'headerUnknown', header: 'match scope' }]);
  });

  it('reports media references that are not in the collection', async () => {
    const services = await freshCollection('recall-tc047-media');
    const report = await runImport(
      contextFor(services),
      textFile('#html:true\n<img src="cat.jpg">\t[sound:meow.mp3]\n<img src="cat.jpg">x\ty\n'),
      await basicOptions(services),
    );
    expect(report.missingMedia).toEqual(['cat.jpg', 'meow.mp3']);
  });

  it('rejects invalid params with VALIDATION', async () => {
    const services = await freshCollection('recall-tc047-validation');
    const ctx = contextFor(services);
    const file = textFile('a\tb\n');
    const base = await basicOptions(services);
    const field = async (options: Record<string, unknown>) => {
      const error = (await runImport(ctx, file, options).catch((e: unknown) => e)) as {
        code: string;
        details?: { field?: string };
      };
      expect(error.code).toBe('VALIDATION');
      return error.details?.field;
    };
    expect(await field({ ...base, duplicates: 'merge' })).toBe('options.duplicates');
    expect(await field({ ...base, notetypeId: 42 })).toBe('options.notetypeId');
    expect(await field({ ...base, deckId: 42 })).toBe('options.deckId');
    expect(await field({ ...base, separator: ':' })).toBe('options.separator');
    expect(await field({ ...base, html: 'yes' })).toBe('options.html');
    expect(await field({ ...base, tags: 'x' })).toBe('options.tags');
    expect(
      await field({
        ...base,
        mapping: { columns: 2, fields: [0, 0], tags: null, guid: null, notetype: null, deck: null },
      }),
    ).toBe('options.mapping');
    const noFile = (await Promise.resolve()
      .then(() => runImport(ctx, 'x' as unknown as File, base))
      .catch((e: unknown) => e)) as { details?: { field?: string } };
    expect(noFile.details?.field).toBe('file');
  });
});

describe('TC-170 duplicate policies (BR-061) and #guid column (BR-060)', () => {
  const FIRST = 'apple\tder Apfel\npear\tdie Birne\n';
  const SECOND = '#html:true\napple\tAPFEL NEU\n<b>pear</b>\tBirne neu\nplum\tdie Pflaume\n';

  async function seeded(name: string) {
    const services = await freshCollection(name);
    const ctx = contextFor(services);
    await runImport(ctx, textFile(FIRST), await basicOptions(services));
    return { services, ctx, before: await snapshot(services) };
  }

  it('skip leaves existing notes alone and lists the duplicates', async () => {
    const { services, ctx, before } = await seeded('recall-tc170-skip');
    const report = await runImport(ctx, textFile(SECOND), await basicOptions(services, { duplicates: 'skip' }));
    expect(report.counts).toMatchObject({ rows: 3, added: 1, updated: 0, duplicates: 0, skipped: 2 });
    expect(report.skipped).toEqual([
      { line: 2, reason: 'duplicate' },
      { line: 3, reason: 'duplicate' },
    ]);
    const after = await snapshot(services);
    expect(after.notes.filter((n) => before.notes.some((b) => b.id === n.id))).toEqual(before.notes);
    expect(readable(after).map((n) => n.fields[0])).toEqual(['apple', 'pear', 'plum']);
  });

  it('update changes the matching notes in place (first field compared stripped)', async () => {
    const { services, ctx, before } = await seeded('recall-tc170-update');
    const report = await runImport(ctx, textFile(SECOND), await basicOptions(services, { duplicates: 'update' }));
    expect(report.counts).toMatchObject({ added: 1, updated: 2, duplicates: 0, skipped: 0, cards: 1 });
    const after = await snapshot(services);
    const apple = after.notes.find((n) => n.id === before.notes[0]?.id);
    expect(apple).toMatchObject({ fields: ['apple', 'APFEL NEU'], guid: before.notes[0]?.guid });
    expect(apple?.searchText).toBe('apple\u001fapfel neu');
    expect(after.notes.find((n) => n.id === before.notes[1]?.id)?.fields).toEqual(['<b>pear</b>', 'Birne neu']);
    expect(after.cards).toHaveLength(3);
    expect(after.config.nextPos).toBe(4);
  });

  it('import as duplicate adds every row as a new note', async () => {
    const { services, ctx } = await seeded('recall-tc170-duplicate');
    const report = await runImport(ctx, textFile(SECOND), await basicOptions(services, { duplicates: 'duplicate' }));
    expect(report.counts).toMatchObject({ added: 3, updated: 0, duplicates: 2, skipped: 0, cards: 3 });
    const after = await snapshot(services);
    expect(after.notes).toHaveLength(5);
    expect(new Set(after.notes.map((n) => n.guid)).size).toBe(5);
  });

  it('rows of the same file are duplicates of each other', async () => {
    const services = await freshCollection('recall-tc170-infile');
    const report = await runImport(
      contextFor(services),
      textFile('kiwi\ta\nKiwi\tb\nkiwi\tc\n'),
      await basicOptions(services, { duplicates: 'skip' }),
    );
    expect(report.counts).toMatchObject({ added: 2, skipped: 1 });
    expect(report.skipped).toEqual([{ line: 3, reason: 'duplicate' }]);
  });

  it('update by #guid column even when the first field changed; unknown guids become new notes with new guids', async () => {
    const { services, ctx, before } = await seeded('recall-tc170-guid');
    const apple = before.notes.find((n) => n.fields[0] === 'apple');
    if (!apple) throw new Error('seed missing');
    const file = textFile(`#guid column:1\n${apple.guid}\tapple (fruit)\tder Apfel\nunknownGu1\tfig\tdie Feige\n`);
    const report = await runImport(ctx, file, await basicOptions(services, { duplicates: 'update' }));
    expect(report.counts).toMatchObject({ added: 1, updated: 1 });
    const after = await snapshot(services);
    expect(after.notes.find((n) => n.id === apple.id)?.fields).toEqual(['apple (fruit)', 'der Apfel']);
    const fig = after.notes.find((n) => n.fields[0] === 'fig');
    expect(fig?.guid).not.toBe('unknownGu1');
  });

  it('a #guid match is skipped under skip, and added as a new note under duplicate', async () => {
    const { services, ctx, before } = await seeded('recall-tc170-guid-policies');
    const apple = before.notes.find((n) => n.fields[0] === 'apple');
    if (!apple) throw new Error('seed missing');
    const text = `#guid column:1\n${apple.guid}\tapple (fruit)\tder Apfel\n`;
    const skip = await runImport(ctx, textFile(text), await basicOptions(services, { duplicates: 'skip' }));
    expect(skip.skipped).toEqual([{ line: 2, reason: 'duplicate' }]);
    const dup = await runImport(ctx, textFile(text), await basicOptions(services, { duplicates: 'duplicate' }));
    expect(dup.counts).toMatchObject({ added: 1, duplicates: 1 });
    expect((await snapshot(services)).notes).toHaveLength(3);
  });

  it('a #guid match with another note type is skipped', async () => {
    const { services, ctx, before } = await seeded('recall-tc170-guid-notetype');
    const apple = before.notes.find((n) => n.fields[0] === 'apple');
    if (!apple) throw new Error('seed missing');
    const options = {
      ...(await basicOptions(services, { duplicates: 'update' })),
      notetypeId: idOfNotetype(before, 'Basic (and reversed card)'),
    };
    const report = await runImport(ctx, textFile(`#guid column:1\n${apple.guid}\tx\ty\n`), options);
    expect(report.skipped).toEqual([{ line: 2, reason: 'notetypeMismatch' }]);
  });

  it('update adds the cards a changed note now needs and keeps the old ones', async () => {
    const services = await freshCollection('recall-tc170-update-cards');
    const snap = await snapshot(services);
    const options = {
      notetypeId: idOfNotetype(snap, 'Basic (optional reversed card)'),
      deckId: idOfDeck(snap, 'Default'),
      duplicates: 'update',
    };
    const ctx = contextFor(services);
    await runImport(ctx, textFile('front\tback\t\n'), options);
    const report = await runImport(ctx, textFile('front\tback\ty\n'), options);
    expect(report.counts).toMatchObject({ updated: 1, cards: 1 });
    expect(readable(await snapshot(services))[0]?.cards).toEqual([
      { ord: 0, deck: 'Default', due: 1 },
      { ord: 1, deck: 'Default', due: 2 },
    ]);
  });

  it('update keeps unmapped fields and tags', async () => {
    const services = await freshCollection('recall-tc170-unmapped');
    const ctx = contextFor(services);
    const mapping = { columns: 3, fields: [0, 1], tags: 2, guid: null, notetype: null, deck: null };
    await runImport(ctx, textFile('a\tb\tt1\n'), await basicOptions(services, { mapping }));
    const report = await runImport(
      ctx,
      textFile('a\n'),
      await basicOptions(services, {
        duplicates: 'update',
        mapping: { columns: 1, fields: [0], tags: null, guid: null, notetype: null, deck: null },
      }),
    );
    expect(report.counts.updated).toBe(1);
    expect(readable(await snapshot(services))[0]).toMatchObject({ fields: ['a', 'b'], tags: ['t1'] });
  });
});

describe('TC-171 malformed rows are skipped and listed', () => {
  it('rows with too many or too few columns and other unusable rows', async () => {
    const services = await freshCollection('recall-tc171');
    const text = [
      '#notetype column:1',
      'Basic\tok 1\tb',
      'Basic\ttoo\tmany\tcolumns',
      'Basic\ttoo few',
      'Basic\t\tempty first field',
      'Nope\tunknown\tnote type',
      'Cloze\tno cloze here\textra',
      'Basic\t"ok 2\nspans two lines"\tb',
      'Basic\tok 3\tb',
    ].join('\n');
    const report = await runImport(contextFor(services), textFile(text), await basicOptions(services));
    expect(report.counts).toEqual({
      rows: 8,
      added: 3,
      updated: 0,
      duplicates: 0,
      skipped: 5,
      cards: 3,
      decksCreated: 0,
    });
    expect(report.skipped).toEqual([
      { line: 3, reason: 'columnCount', expected: 3, actual: 4 },
      { line: 4, reason: 'columnCount', expected: 3, actual: 2 },
      { line: 5, reason: 'emptyFirstField' },
      { line: 6, reason: 'unknownNotetype' },
      { line: 7, reason: 'noCards' },
    ]);
    expect(readable(await snapshot(services)).map((n) => n.fields[0])).toEqual([
      'ok 1',
      'ok 2<br>spans two lines',
      'ok 3',
    ]);
  });

  it('a note type with fewer fields than mapped columns accepts empty extras only', async () => {
    const services = await freshCollection('recall-tc171-extras');
    const snap = await snapshot(services);
    const report = await runImport(contextFor(services), textFile('a\tb\t\nc\td\te\n'), {
      notetypeId: idOfNotetype(snap, 'Basic'),
      deckId: idOfDeck(snap, 'Default'),
    });
    expect(report.counts.added).toBe(1);
    expect(report.skipped).toEqual([{ line: 2, reason: 'tooManyFields' }]);
  });

  it('deck names that cannot be used are skipped', async () => {
    const services = await freshCollection('recall-tc171-deck');
    const db = await collectionDb(services);
    await db.put('decks', { id: 77, name: 'Filtered', nameKey: 'filtered', mod: 0, dyn: 1, terms: [], resched: true });
    const report = await runImport(
      contextFor(services),
      textFile('#deck column:3\nq1\ta\tA:: ::B\nq2\ta\tFiltered::Sub\nq3\ta\tFiltered\nq4\ta\t\n'),
      await basicOptions(services),
    );
    expect(report.skipped).toEqual([
      { line: 2, reason: 'invalidDeck' },
      { line: 3, reason: 'invalidDeck' },
      { line: 4, reason: 'invalidDeck' },
    ]);
    // An empty deck column uses the chosen deck.
    expect(readable(await snapshot(services)).map((n) => n.cards[0]?.deck)).toEqual(['Default']);
  });
});

describe('TC-173 BR-062 positions in file order', () => {
  it('new cards get positions from nextPos = 100 in file order and nextPos advances', async () => {
    const services = await freshCollection('recall-tc173');
    const db = await collectionDb(services);
    const config = (await db.get('meta', 'config')) as { key: string; value: CollectionConfig };
    await db.put('meta', { key: 'config', value: { ...config.value, nextPos: 100 } });
    const snap = await snapshot(services);
    const report = await runImport(contextFor(services), textFile('one\t1\ntwo\t2\nthree\t3\n'), {
      notetypeId: idOfNotetype(snap, 'Basic (and reversed card)'),
      deckId: idOfDeck(snap, 'Default'),
    });
    expect(report.counts.cards).toBe(6);
    const after = await snapshot(services);
    expect(readable(after).map((n) => [n.fields[0], n.cards.map((c) => c.due)])).toEqual([
      ['one', [100, 100]],
      ['two', [101, 101]],
      ['three', [102, 102]],
    ]);
    expect(after.cards.every((c) => c.type === 0 && c.queue === 0 && c.ivl === 0 && c.reps === 0)).toBe(true);
    expect(after.config.nextPos).toBe(103);
  });
});

describe('write requests of a chunk are issued together (#65, NFR-PERF-004)', () => {
  type Put = (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) => IDBRequest<IDBValidKey>;
  const originalPut = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put')?.value as Put;

  /** Wraps IDBObjectStore.put; `fail(store, n)` makes the n-th put on a store throw like a bad key. */
  function trackPuts(fail?: { store: string; call: number }) {
    let pending = 0;
    let peak = 0;
    const calls = new Map<string, number>();
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      const call = (calls.get(this.name) ?? 0) + 1;
      calls.set(this.name, call);
      if (fail?.store === this.name && fail.call === call) {
        throw new DOMException('Test: invalid key', 'DataError');
      }
      const request = originalPut.apply(this, args);
      pending += 1;
      peak = Math.max(peak, pending);
      const settle = () => {
        pending -= 1;
      };
      request.addEventListener('success', settle);
      request.addEventListener('error', settle);
      return request;
    });
    return {
      peak: () => peak,
      restore: () => {
        spy.mockRestore();
      },
    };
  }

  const rows = (n: number) => Array.from({ length: n }, (_, i) => `front ${String(i)}\tback ${String(i)}`).join('\n');

  it('a chunk of 40 rows has all 80 note and card puts in flight at once', async () => {
    const services = await freshCollection('recall-65-pipeline');
    const ctx = contextFor(services);
    const options = await basicOptions(services);
    const puts = trackPuts();
    try {
      const report = await runImport(ctx, textFile(rows(40)), options);
      expect(report.counts).toMatchObject({ added: 40, cards: 40 });
      expect(puts.peak()).toBeGreaterThanOrEqual(80);
    } finally {
      puts.restore();
    }
    const after = await snapshot(services);
    expect(after.notes).toHaveLength(40);
    expect(after.cards).toHaveLength(40);
    expect(after.notes.every((note) => note.mod > 0)).toBe(true);
    expect(after.cards.every((card) => card.mod > 0)).toBe(true);
  });

  it('a write that fails while others are in flight rolls the whole import back', async () => {
    const services = await freshCollection('recall-65-rollback');
    const ctx = contextFor(services);
    const options = await basicOptions(services);
    const before = await snapshot(services);
    const puts = trackPuts({ store: 'cards', call: 25 });
    try {
      const error = (await runImport(ctx, textFile(rows(40)), options).catch((e: unknown) => e)) as { code?: string };
      expect(error.code).toBeDefined();
    } finally {
      puts.restore();
    }
    const after = await snapshot(services);
    expect(after.notes).toEqual(before.notes);
    expect(after.cards).toEqual(before.cards);
    expect(after.config.nextPos).toBe(before.config.nextPos);
  });

  it('a row updating a note added earlier in the same chunk sees that note and its cards', async () => {
    const services = await freshCollection('recall-65-same-chunk');
    const ctx = contextFor(services);
    const options = await basicOptions(services, { duplicates: 'update' });
    const report = await runImport(ctx, textFile('apple\tone\npear\ttwo\napple\tthree\n'), options);
    expect(report.counts).toMatchObject({ added: 2, updated: 1, cards: 2 });
    const after = await snapshot(services);
    expect(readable(after).map((n) => n.fields)).toEqual(
      expect.arrayContaining([
        ['apple', 'three'],
        ['pear', 'two'],
      ]),
    );
    expect(after.cards).toHaveLength(2);
  });
});
