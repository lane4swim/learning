// Restore throughput (#64, NFR-PERF-004, plan IU-016): the write pass hashes nothing again, reads
// no cards back, and issues each chunk's requests together. Results are compared in TC-049.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Card, DailyStats, Deck, Note, RevlogEntry } from '../../../src/domain/model/types';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { FIXTURE_DATA, FIXTURE_OPTIONS } from '../../../tools/gen-backup-fixture/fixture';
import { backupBytes, entriesOf } from '../../fixtures/malicious/backup/build';
import { call, ctxFor, dump, fileOf, newProfile } from './helpers';

const hashed = vi.hoisted(() => ({ bytes: 0 }));

vi.mock('../../../src/domain/backup/sha256', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/domain/backup/sha256')>();
  return {
    ...actual,
    streamingSha256: () => {
      const hash = actual.streamingSha256();
      return {
        update(chunk: Uint8Array) {
          hashed.bytes += chunk.length;
          hash.update(chunk);
        },
        digest: () => hash.digest(),
      };
    },
  };
});

afterEach(() => {
  closeCollectionDb();
  vi.restoreAllMocks();
});

const COUNT = 60;
const LANG = 1_766_050_300_001;

/** COUNT Basic notes with a card each; cards 0…9 study in Default but belong to Lang (odid). */
function data() {
  const base = FIXTURE_DATA.notes[0] as Note;
  const defaultDeck = FIXTURE_DATA.decks.find((d) => d.id === 1) as Deck;
  const notes: Note[] = [];
  const cards: Card[] = [];
  const revlog: RevlogEntry[] = [];
  for (let i = 0; i < COUNT; i += 1) {
    const nid = 1_766_050_400_000 + i;
    const cid = 1_766_050_500_000 + i;
    notes.push({
      ...base,
      id: nid,
      guid: `w64guid${String(i).padStart(3, '0')}`,
      fields: [`front ${String(i)}`, 'back'],
    });
    cards.push({ ...(FIXTURE_DATA.cards[1] as Card), id: cid, nid, ord: 0, did: 1, odid: i < 10 ? LANG : 0 });
    revlog.push(
      { id: 1_766_000_000_000 + i * 1000, cid, ease: 3, ivl: -600, lastIvl: 0, factor: 2500, time: 5000, type: 0 },
      { id: 1_766_100_000_000 + i * 1000, cid, ease: 3, ivl: 1, lastIvl: -600, factor: 2500, time: 4000, type: 0 },
    );
  }
  const decks = [...FIXTURE_DATA.decks, { ...defaultDeck, id: LANG, name: 'Lang', nameKey: 'lang' }];
  return { ...FIXTURE_DATA, decks, notes, cards, revlog };
}

async function restore(bytes: Uint8Array) {
  const target = await newProfile();
  return call<{ database: string }>('import.run', { kind: 'backup', file: fileOf(bytes) }, ctxFor(target.services));
}

type Put = (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) => IDBRequest<IDBValidKey>;
const originalPut = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put')?.value as Put;

function trackPuts() {
  let pending = 0;
  let peak = 0;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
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
  return { peak: () => peak };
}

describe('restore write pass (#64)', () => {
  it('hashes every entry of the file once: the validation pass verifies, the write pass trusts it', async () => {
    const bytes = await backupBytes(data(), FIXTURE_OPTIONS);
    const entries = entriesOf(bytes);
    const checked = Object.entries(entries)
      .filter(([name]) => name !== 'manifest.json')
      .reduce((total, [, content]) => total + content.length, 0);
    hashed.bytes = 0;
    await restore(bytes);
    expect(hashed.bytes).toBe(checked);
  });

  it('reads no card back while writing the review log', async () => {
    const bytes = await backupBytes(data(), FIXTURE_OPTIONS);
    const gets = vi.spyOn(IDBObjectStore.prototype, 'get');
    await restore(bytes);
    const cardReads = gets.mock.contexts.filter((store) => (store as IDBObjectStore).name === 'cards');
    expect(cardReads).toHaveLength(0);
  });

  it(`has a chunk's ${String(COUNT)} note puts in flight at once`, async () => {
    const bytes = await backupBytes(data(), FIXTURE_OPTIONS);
    const puts = trackPuts();
    await restore(bytes);
    expect(puts.peak()).toBeGreaterThanOrEqual(COUNT);
  });

  it('adds the reviews of a card in a filtered deck to its home deck (BR-071)', async () => {
    const bytes = await backupBytes(data(), FIXTURE_OPTIONS);
    const { database } = await restore(bytes);
    closeCollectionDb();
    const stats = (await dump(database)).dailyStats as DailyStats[];
    const reviews = (did: number) => stats.filter((s) => s.did === did).reduce((n, s) => n + s.count, 0);
    expect(reviews(LANG)).toBe(20);
    expect(reviews(1)).toBe(2 * COUNT - 20);
  });
});
