// TC-191 (plan IU-034, BR-070, FR-096, FR-102): search.run returns the first page as soon as it is
// full and the total later (a second call with limit 0); sorting by a non-indexed column collects
// ids and sort keys only; every FR-096 column sorts in both directions; params are validated.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Card, Note } from '../../../src/domain/model/types';
import { methods } from '../../../src/worker/rpc/methods/search';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import {
  lastSearchStats,
  setSearchEnv,
  type CardRow,
  type NoteRow,
  type SearchResult,
} from '../../../src/worker/services/search';
import { DS02_OFFSET, loadDs02, type Ds02 } from '../../scenarios/search/ds02';
import { ctxFor } from '../restore/helpers';
import { RecallError } from '../../../src/shared/errors';

let x: Ds02;
beforeAll(async () => {
  x = await loadDs02();
  setSearchEnv({ now: () => x.nowMs, timezoneOffset: () => DS02_OFFSET });
}, 60_000);
afterAll(() => {
  setSearchEnv(undefined);
  closeCollectionDb();
});

async function run(params: Record<string, unknown>, cancelAt?: number): Promise<SearchResult> {
  const method = methods['search.run'];
  if (!method) throw new Error('search.run is not registered');
  return (await method(params, ctxFor(x.services, cancelAt === undefined ? {} : { cancelAt }))) as SearchResult;
}

const noteOf = (c: Card): Note => {
  const note = x.notes.get(c.nid);
  if (!note) throw new Error('missing note');
  return note;
};
/** Created order: note id, then template ord (Anki's card "created" column). */
const created = (a: Card, b: Card): number => a.nid - b.nid || a.ord - b.ord;

describe('TC-191 streaming', () => {
  it('returns the first page before the total; the total follows with limit 0', async () => {
    const result = await run({ query: '-zzzz', mode: 'cards', limit: 200 });
    expect(result.rows).toHaveLength(200);
    expect(result.total).toBeNull();
    // Only the notes and cards of the first page were read, not the whole collection.
    expect(lastSearchStats().notesRead).toBeLessThan(400);
    const expected = [...x.cards]
      .sort(created)
      .slice(0, 200)
      .map((c) => c.id);
    expect((result.rows as CardRow[]).map((r) => r.id)).toEqual(expected);
    const total = await run({ query: '-zzzz', mode: 'cards', limit: 0 });
    expect(total).toEqual({ total: x.cards.length, rows: [] });
  });

  it('streams an index-backed query the same way', async () => {
    const result = await run({ query: 'deck:Languages is:review', mode: 'cards', limit: 50 });
    expect(result.rows).toHaveLength(50);
    expect(result.total).toBeNull();
    expect(lastSearchStats().plan).toBe('deck');
    const total = await run({ query: 'deck:Languages is:review', mode: 'cards', limit: 0 });
    expect(total.total).toBeGreaterThan(50);
  });

  it('answers with the total at once when the scan finished within the page', async () => {
    const result = await run({ query: 'is:suspended flag:1', mode: 'cards', limit: 200 });
    const expected = x.cards.filter((c) => c.queue === -1 && (c.flags & 7) === 1).sort(created);
    expect(result.total).toBe(expected.length);
    expect((result.rows as CardRow[]).map((r) => r.id)).toEqual(expected.map((c) => c.id));
  });

  it('pages with offset in the same order, ascending and descending', async () => {
    const all = [...x.cards].filter((c) => c.type === 0).sort(created);
    for (const desc of [false, true]) {
      const order = desc ? [...all].reverse() : all;
      const page = await run({ query: 'is:new', sort: { column: 'created', desc }, offset: 300, limit: 100 });
      expect((page.rows as CardRow[]).map((r) => r.id)).toEqual(order.slice(300, 400).map((c) => c.id));
    }
  });

  it('notes mode lists each matching note once with its card count', async () => {
    const result = await run({ query: 'note:Cloze', mode: 'notes', limit: 20 });
    const notes = [...x.notes.values()]
      .filter((n) => x.notetypes.get(n.mid)?.name === 'Cloze')
      .sort((a, b) => a.id - b.id);
    const rows = result.rows as NoteRow[];
    expect(rows.map((r) => r.id)).toEqual(notes.slice(0, 20).map((n) => n.id));
    for (const row of rows) expect(row.cards).toBe(x.cards.filter((c) => c.nid === row.id).length);
    expect(rows[0]).toMatchObject({ notetype: 'Cloze', created: rows[0]?.id });
  });
});

type Column =
  'sortField' | 'card' | 'deck' | 'due' | 'interval' | 'ease' | 'reviews' | 'lapses' | 'created' | 'modified';

const deckName = (did: number): string => x.decks.get(did)?.name.toLowerCase() ?? '';
/** Template name; a cloze note type has one template for every ord. */
const templateOf = (c: Card): string => {
  const nt = x.notetypes.get(noteOf(c).mid);
  return (nt?.type === 1 ? nt.tmpls[0] : nt?.tmpls.find((t) => t.ord === c.ord))?.name ?? '';
};
const template = (c: Card): string => templateOf(c).toLowerCase();
const sfld = (c: Card): string | number => {
  const value = noteOf(c).sfld;
  return typeof value === 'string' ? value.toLowerCase() : value;
};
const dueKey = (c: Card): number[] => {
  if (c.type === 0) return [1, c.due];
  if (c.queue === 1) return [0, x.today];
  return [0, c.due];
};
const easeKey = (c: Card): number => c.fsrs?.d ?? c.factor / 1000;
const KEYS: Record<Column, (c: Card) => Array<string | number>> = {
  sortField: (c) => [sfld(c)],
  card: (c) => [template(c)],
  deck: (c) => [deckName(c.did)],
  due: dueKey,
  interval: (c) => [c.ivl],
  ease: (c) => [easeKey(c)],
  reviews: (c) => [c.reps],
  lapses: (c) => [c.lapses],
  created: () => [],
  modified: (c) => [c.mod],
};
function compareKeys(a: ReadonlyArray<string | number>, b: ReadonlyArray<string | number>): number {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const l = a[i];
    const r = b[i];
    if (l === r) continue;
    if (l === undefined) return -1;
    if (r === undefined) return 1;
    if (typeof l !== typeof r) return typeof l === 'number' ? -1 : 1;
    return l < r ? -1 : 1;
  }
  return 0;
}

describe('large candidate sets read note keys only as far as the page needs (#79)', () => {
  /**
   * Note keys returned by IDBObjectStore.getAllKeys on the notes store by the time `fn` resolves.
   * The total goes on counting in the background after the page, so later requests are left out.
   */
  async function noteKeysRead(fn: () => Promise<unknown>): Promise<number> {
    const spy = vi.spyOn(IDBObjectStore.prototype, 'getAllKeys');
    try {
      await fn();
      return spy.mock.calls.reduce((total, _call, i) => {
        const store = spy.mock.contexts[i] as IDBObjectStore;
        const request = spy.mock.results[i]?.value as IDBRequest<IDBValidKey[]>;
        if (store.name !== 'notes' || request.readyState !== 'done') return total;
        return total + request.result.length;
      }, 0);
    } finally {
      spy.mockRestore();
    }
  }

  const review = (c: Card) => c.type === 2 || c.type === 3;

  it('is:review (more candidates than the small-set path takes) reads a few chunks of note keys', async () => {
    const all = x.cards.filter(review).sort(created);
    expect(all.length).toBeGreaterThan(2000);
    let result: SearchResult | undefined;
    const read = await noteKeysRead(async () => {
      result = await run({ query: 'is:review', mode: 'cards', limit: 50 });
    });
    expect((result?.rows as CardRow[]).map((r) => r.id)).toEqual(all.slice(0, 50).map((c) => c.id));
    expect(read).toBeLessThan(x.notes.size / 4);
  });

  it('descending order reads no full list of note keys either and keeps the order', async () => {
    const all = x.cards.filter(review).sort(created).reverse();
    let result: SearchResult | undefined;
    const read = await noteKeysRead(async () => {
      result = await run({ query: 'is:review', mode: 'cards', sort: { column: 'created', desc: true }, limit: 50 });
    });
    expect((result?.rows as CardRow[]).map((r) => r.id)).toEqual(all.slice(0, 50).map((c) => c.id));
    expect(read).toBeLessThan(x.notes.size / 4);
  });

  it('pages past the first chunks and counts the rest the same as before', async () => {
    const all = x.cards.filter(review).sort(created);
    const page = await run({ query: 'is:review', mode: 'cards', offset: 1500, limit: 100 });
    expect((page.rows as CardRow[]).map((r) => r.id)).toEqual(all.slice(1500, 1600).map((c) => c.id));
    const total = await run({ query: 'is:review', mode: 'cards', limit: 0 });
    expect(total.total).toBe(all.length);
  });
});

describe('TC-191 sorting (FR-096)', () => {
  const columns: Column[] = [
    'sortField',
    'card',
    'deck',
    'due',
    'interval',
    'ease',
    'reviews',
    'lapses',
    'created',
    'modified',
  ];
  it.each(columns.flatMap((column) => [false, true].map((desc) => [column, desc] as const)))(
    'sorts by %s (desc %s)',
    async (column, desc) => {
      const query = 'deck:Science';
      const matching = x.cards.filter((c) => [c.did, c.odid].some((d) => deckName(d).startsWith('science')));
      const sorted = [...matching].sort((a, b) => {
        const byKey = compareKeys(KEYS[column](a), KEYS[column](b));
        return (desc ? -byKey : byKey) || (desc ? -created(a, b) : created(a, b));
      });
      const result = await run({ query, sort: { column, desc }, offset: 100, limit: 150 });
      expect((result.rows as CardRow[]).map((r) => r.id)).toEqual(sorted.slice(100, 250).map((c) => c.id));
      if (column !== 'created') {
        // A non-indexed sort needs the full candidate set, kept as ids plus keys only.
        expect(result.total).toBe(matching.length);
        expect(lastSearchStats().keysCollected).toBe(matching.length);
      }
    },
  );
});

describe('TC-191 rows', () => {
  it('a card row carries the FR-096 columns', async () => {
    const card = [...x.cards].filter((c) => c.type === 2).sort(created)[0];
    if (!card) throw new Error('no review card');
    const result = await run({ query: `cid:${String(card.id)}` });
    const note = noteOf(card);
    expect(result.rows).toEqual([
      {
        id: card.id,
        nid: card.nid,
        mid: note.mid,
        did: card.did,
        odid: card.odid,
        ord: card.ord,
        deck: x.decks.get(card.did)?.name,
        notetype: x.notetypes.get(note.mid)?.name,
        template: templateOf(card),
        sortField: note.sfld,
        queue: card.queue,
        type: card.type,
        due: card.due,
        ivl: card.ivl,
        factor: card.factor,
        difficulty: card.fsrs?.d ?? null,
        reps: card.reps,
        lapses: card.lapses,
        flags: card.flags,
        created: card.nid,
        modified: card.mod,
        noteModified: note.mod,
        tags: note.tags,
      },
    ]);
    expect(result.total).toBe(1);
  });
});

describe('TC-191 validation and cancel', () => {
  it.each([
    [{ query: 1 }, 'query'],
    [{ query: '', mode: 'decks' }, 'mode'],
    [{ query: '', limit: 201 }, 'limit'],
    [{ query: '', limit: -1 }, 'limit'],
    [{ query: '', offset: 1.5 }, 'offset'],
    [{ query: '', sort: { column: 'size' } }, 'sort'],
  ])('rejects %j', async (params, field) => {
    await expect(run(params)).rejects.toMatchObject({ code: 'VALIDATION', details: { field } });
  });

  it('reports a syntax error with its code and position', async () => {
    const error = await run({ query: 'deck:a (b' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RecallError);
    expect(error).toMatchObject({
      code: 'VALIDATION',
      details: { field: 'query', syntax: 'UNCLOSED_PAREN', position: 7 },
    });
  });

  it('stops between chunks when cancelled', async () => {
    await expect(run({ query: '-zzzz', sort: { column: 'due' } }, 2)).rejects.toMatchObject({ code: 'CANCELLED' });
  });
});
