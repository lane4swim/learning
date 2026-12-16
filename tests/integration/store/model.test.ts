// TC-126 ids (FR-006), TC-127 mod stamping without usn (FR-004), TC-128 unknown fields under `extra` (BR-063).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { IDBPDatabase } from 'idb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nextIds } from '../../../src/domain/model/ids';
import type { Card, Note, RevlogEntry } from '../../../src/domain/model/types';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { createReader, createRepo } from '../../../src/worker/store/repo';
import { joinExtra, splitExtra } from '../../../src/worker/store/repo/extra';
import { runCommand } from '../../../src/worker/store/tx';

const writer = { assertWriter: () => undefined };
const NOW = 1_734_264_000_123; // epoch ms
let db: IDBPDatabase;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  db = await prepareCollection('recall-model');
});
afterEach(() => {
  db.close();
});

function note(id: number, extra: Partial<Note> = {}): Note {
  return {
    id,
    guid: `g${String(id)}`,
    mid: 1,
    mod: 0,
    tags: [],
    fields: ['a', 'b'],
    sfld: 'a',
    csum: 1,
    searchText: 'a b',
    ...extra,
  };
}

describe('TC-126 id generator', () => {
  it('uses the current millisecond when it is free', () => {
    expect(nextIds(NOW, undefined)).toEqual([NOW]);
    expect(nextIds(NOW, NOW - 5)).toEqual([NOW]);
  });

  it('takes the next free value on a collision', () => {
    expect(nextIds(NOW, NOW)).toEqual([NOW + 1]);
    expect(nextIds(NOW, NOW + 40)).toEqual([NOW + 41]);
  });

  it('10 000 ids created within the same millisecond are unique and strictly increasing', () => {
    const ids = nextIds(NOW, undefined, 10_000);
    expect(new Set(ids).size).toBe(10_000);
    expect(ids.every((id, i) => i === 0 || id > (ids[i - 1] ?? Infinity))).toBe(true);
  });

  it('the repository allocates ids above the highest key of the store, inside the command', async () => {
    await runCommand(db, ['notes'], writer, async (tx) => {
      await createRepo(tx).put('notes', note(NOW + 10));
    });
    const ids = await runCommand(db, ['notes'], writer, (tx) => createRepo(tx).nextIds('notes', NOW, 3));
    expect(ids).toEqual([NOW + 11, NOW + 12, NOW + 13]);
  });
});

describe('TC-127 mod stamping', () => {
  it('save sets mod to the injected clock in epoch seconds and never writes usn', async () => {
    const withUsn = { ...note(1), usn: -1 } as Note;
    await runCommand(db, ['notes'], writer, async (tx) => {
      await createRepo(tx).save('notes', withUsn, NOW);
    });
    const stored = await createReader(db).get('notes', 1);
    expect(stored?.mod).toBe(1_734_264_000);
    expect(stored).not.toHaveProperty('usn');
  });

  it('stamps every saved record of a multi-store command', async () => {
    const card: Card = {
      id: 2,
      nid: 1,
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
    await runCommand(db, ['notes', 'cards'], writer, async (tx) => {
      const repo = createRepo(tx);
      await repo.save('notes', note(1), NOW);
      await repo.save('cards', card, NOW + 2000);
    });
    const reader = createReader(db);
    expect((await reader.get('notes', 1))?.mod).toBe(1_734_264_000);
    expect((await reader.get('cards', 2))?.mod).toBe(1_734_264_002);
  });

  it('does not add mod to stores whose records have none', async () => {
    const entry: RevlogEntry = { id: NOW, cid: 2, ease: 3, ivl: 1, lastIvl: 0, factor: 2500, time: 4000, type: 0 };
    await runCommand(db, ['revlog'], writer, async (tx) => {
      await createRepo(tx).save('revlog', entry, NOW);
    });
    expect(await createReader(db).get('revlog', NOW)).toEqual(entry);
  });
});

describe('TC-128 unknown fields under extra', () => {
  it('moves unknown top-level fields to extra and drops usn', () => {
    const raw = { ...note(5), usn: 3, futureField: { a: 1 }, extra: { older: true } };
    const record = splitExtra('notes', raw);
    expect(record).not.toHaveProperty('futureField');
    expect(record).not.toHaveProperty('usn');
    expect(record.extra).toEqual({ older: true, futureField: { a: 1 } });
  });

  it('keeps unknown fields unchanged through read → write → read', async () => {
    const raw = { ...note(5), futureField: { a: [1, 2] }, laterFlag: 'x' };
    await runCommand(db, ['notes'], writer, async (tx) => {
      await createRepo(tx).save('notes', splitExtra('notes', raw), NOW);
    });
    const read = await createReader(db).get('notes', 5);
    if (!read) throw new Error('note missing');
    await runCommand(db, ['notes'], writer, async (tx) => {
      await createRepo(tx).save('notes', { ...read, fields: ['changed', 'b'] }, NOW + 1000);
    });
    const flat = joinExtra(await createReader(db).get('notes', 5));
    expect(flat).toMatchObject({ futureField: { a: [1, 2] }, laterFlag: 'x', fields: ['changed', 'b'] });
    expect(flat).not.toHaveProperty('extra');
  });

  it('knows the Appendix F.2 keys of config, decks, presets and note types', () => {
    const deck = splitExtra('decks', { id: 1, name: 'A', nameKey: 'a', dyn: 0, conf: 1, reviewLimit: 50 });
    expect(deck.extra).toEqual({ reviewLimit: 50 });
    const preset = splitExtra('presets', { id: 1, name: 'Default', new: { perDay: 20 }, paramSearch: 1 });
    expect(preset.extra).toEqual({ paramSearch: 1 });
  });
});
