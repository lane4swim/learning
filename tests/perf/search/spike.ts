// TC-188 spike: raw IndexedDB access patterns of BR-070 on DS-06, measured before the search
// engine exists. Index-backed: one index range read plus the notes of the first page. Free text:
// a primary scan of `notes` in chunks with a substring test on searchText.
import type { IDBPDatabase } from 'idb';
import type { Card, Deck, Note } from '../../../src/domain/model/types';

const PAGE = 200;
const CHUNK = 2000;

async function notesOf(db: IDBPDatabase, ids: readonly number[]): Promise<Note[]> {
  const tx = db.transaction('notes');
  const notes = await Promise.all(ids.map((id) => tx.store.get(id) as Promise<Note>));
  await tx.done;
  return notes;
}

export async function spikeDeck(db: IDBPDatabase, top: string): Promise<number> {
  const decks = (await db.getAll('decks')) as Deck[];
  const ids = decks.filter((d) => d.name === top || d.name.startsWith(`${top}::`)).map((d) => d.id);
  const tx = db.transaction('cards');
  const index = tx.store.index('sched');
  const keys = (
    await Promise.all(ids.map((did) => index.getAllKeys(IDBKeyRange.bound([did], [did, []]))))
  ).flat() as number[];
  await tx.done;
  keys.sort((a, b) => a - b);
  const page = keys.slice(0, PAGE);
  const ctx = db.transaction('cards');
  const cards = (await Promise.all(page.map((id) => ctx.store.get(id)))) as Card[];
  await notesOf(
    db,
    cards.map((c) => c.nid),
  );
  return keys.length;
}

export async function spikeIsDue(db: IDBPDatabase, today: number): Promise<number> {
  const tx = db.transaction('cards');
  const cards = (await tx.store.index('queueDue').getAll(IDBKeyRange.bound([2, -Infinity], [2, today]))) as Card[];
  await tx.done;
  cards.sort((a, b) => a.nid - b.nid || a.ord - b.ord);
  await notesOf(
    db,
    cards.slice(0, PAGE).map((c) => c.nid),
  );
  return cards.length;
}

export async function spikeText(db: IDBPDatabase, term: string, untilPage: boolean): Promise<number> {
  let after: number | undefined;
  let found = 0;
  for (;;) {
    const range = after === undefined ? null : IDBKeyRange.lowerBound(after, true);
    const notes = (await db.getAll('notes', range, CHUNK)) as Note[];
    if (notes.length === 0) break;
    for (const note of notes) if (note.searchText.includes(term)) found++;
    after = notes[notes.length - 1]?.id;
    if (untilPage && found >= PAGE) break;
  }
  return found;
}

/** Variant: the key space split into `parts` ranges read concurrently, each in its own transaction. */
export async function spikeTextParallel(db: IDBPDatabase, term: string, parts: number): Promise<number> {
  const tx = db.transaction('notes');
  const first = (await tx.store.openCursor())?.key as number;
  const last = (await tx.store.openCursor(null, 'prev'))?.key as number;
  await tx.done;
  const step = Math.ceil((last - first + 1) / parts);
  const counts = await Promise.all(
    Array.from({ length: parts }, async (_, i) => {
      const lower = first + i * step;
      const upper = Math.min(last, lower + step - 1);
      let after: number | undefined;
      let found = 0;
      for (;;) {
        const range = IDBKeyRange.bound(after ?? lower, upper, after !== undefined, false);
        const notes = (await db.getAll('notes', range, CHUNK)) as Note[];
        if (notes.length === 0) break;
        for (const note of notes) if (note.searchText.includes(term)) found++;
        after = notes[notes.length - 1]?.id;
        if (after === upper) break;
      }
      return found;
    }),
  );
  return counts.reduce((a, b) => a + b, 0);
}

/** Variant: index keys only, then the first page's records (no values for the whole range). */
export async function spikeIsDueKeys(db: IDBPDatabase, today: number): Promise<number> {
  const tx = db.transaction('cards');
  const keys = (await tx.store.index('queueDue').getAllKeys(IDBKeyRange.bound([2, -Infinity], [2, today]))) as number[];
  await tx.done;
  keys.sort((a, b) => a - b);
  const ctx = db.transaction('cards');
  const cards = (await Promise.all(keys.slice(0, PAGE).map((id) => ctx.store.get(id)))) as Card[];
  await notesOf(
    db,
    cards.map((c) => c.nid),
  );
  return keys.length;
}
