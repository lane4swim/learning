// TC-008 (AC-IU-049-1; FR-009, API-002, §11.3): Check collection on a deliberately corrupted
// collection reports each fix, rebuilds searchText, csum and dailyStats, clears the undo stack and
// takes a backup first; a second run finds nothing to fix. Plan IU-049.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card, DailyStats, Note, RevlogEntry } from '../../../src/domain/model/types';
import { RecallError } from '../../../src/shared/errors';
import type { Progress } from '../../../src/shared/rpc';
import { methods } from '../../../src/worker/rpc/methods/check';
import type { MethodContext } from '../../../src/worker/rpc/types';
import { listBackups } from '../../../src/worker/services/autoBackup';
import { closeCollectionDb, collectionDb, deriveFields } from '../../../src/worker/services/collection';
import { createReader, createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';
import { cardOf, config, freshCollection, note, notetype, seed, servicesFor } from '../study/helpers';

const services = servicesFor('recall-check');

function context(progress: Progress[] = [], cancelAfter = Number.POSITIVE_INFINITY): MethodContext {
  let checks = 0;
  return {
    services,
    signal: new AbortController().signal,
    progress: (p) => progress.push(p),
    throwIfCancelled: () => {
      checks += 1;
      if (checks > cancelAfter) throw new RecallError('CANCELLED', 'Cancelled');
    },
  };
}

function call(name: string, params: unknown, ctx = context()): Promise<unknown> {
  const method = methods[name];
  if (!method) throw new Error(`${name} is not registered`);
  return Promise.resolve().then(() => method(params, ctx));
}

interface CheckReport {
  fixed: Record<string, number>;
  rebuilt: { notes: number; dailyStats: number };
  durationMs: number;
}

const NOTHING = {
  orphanedCards: 0,
  notesWithoutNotetype: 0,
  cardsWithoutDeck: 0,
  invalidDue: 0,
  invalidOdue: 0,
  fieldCounts: 0,
  missingCards: 0,
};

const revlog = (id: number, cid: number): RevlogEntry => ({
  id,
  cid,
  ease: 3,
  ivl: 1,
  lastIvl: 0,
  factor: 2500,
  time: 4000,
  type: 0,
});

beforeEach(async () => {
  await freshCollection(services);
  const basic = (await notetype(services, 'Basic')).id;
  const reversed = (await notetype(services, 'Basic (and reversed card)')).id;
  const { nextPos } = await config(services);
  await seed(services, {
    notes: [
      note(100, basic, ['healthy', 'fine']),
      note(300, 777, ['gone type', 'x']),
      note(400, basic, ['lost deck', 'x']),
      note(500, basic, ['bad due', 'x']),
      note(600, basic, ['stale odue', 'x']),
      note(700, basic, ['three', 'fields', 'here']),
      note(800, reversed, ['reversed', 'only one card']),
      note(900, basic, ['one field']),
    ],
    cards: [
      cardOf(101, 100, 1, 'new', nextPos),
      cardOf(201, 9_999, 1, 'new', nextPos),
      cardOf(301, 300, 1, 'new', nextPos),
      cardOf(401, 400, 555, 'new', nextPos),
      cardOf(501, 500, 1, 'new', 5_000_000),
      cardOf(601, 600, 1, 'new', nextPos, { odid: 1, odue: 20 }),
      cardOf(701, 700, 1, 'new', nextPos),
      cardOf(801, 800, 1, 'new', nextPos, { ord: 0 }),
      cardOf(901, 900, 1, 'new', nextPos),
    ],
  });
  const db = await collectionDb(services);
  await runCommand(db, ['revlog', 'dailyStats', 'undo'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    await repo.put('revlog', revlog(Date.UTC(2027, 0, 20, 12), 101));
    await repo.put('dailyStats', {
      day: 3,
      did: 1,
      count: 99,
      timeMs: 1,
      byType: [99, 0, 0, 0, 0],
      again: 0,
      youngCorrect: 0,
      youngTotal: 0,
      matureCorrect: 0,
      matureTotal: 0,
      introduced: 0,
    });
    await repo.put('undo', { label: 'edit', ops: [], created: 1 });
  });
});
afterEach(() => {
  closeCollectionDb();
});

async function all<T>(store: 'cards' | 'notes' | 'dailyStats' | 'undo'): Promise<T[]> {
  return (await createReader(await collectionDb(services)).getAll(store)) as T[];
}

describe('TC-008 collection.check (AC-IU-049-1)', () => {
  it('repairs every kind of damage, rebuilds the derived data and clears undo', async () => {
    const { nextPos } = await config(services);
    const progress: Progress[] = [];
    const report = (await call('collection.check', {}, context(progress))) as CheckReport;

    expect(report.fixed).toEqual({
      orphanedCards: 1,
      notesWithoutNotetype: 1,
      cardsWithoutDeck: 1,
      invalidDue: 1,
      invalidOdue: 1,
      fieldCounts: 2,
      missingCards: 1,
    });
    expect(report.rebuilt.notes).toBe(7);
    expect(report.rebuilt.dailyStats).toBe(1);
    expect(report.durationMs).toBeGreaterThanOrEqual(0);

    const cards = new Map((await all<Card>('cards')).map((c) => [c.id, c]));
    const notes = new Map((await all<Note>('notes')).map((n) => [n.id, n]));
    expect(cards.has(201)).toBe(false);
    expect(cards.has(301)).toBe(false);
    expect(notes.has(300)).toBe(false);
    expect(cards.get(401)?.did).toBe(1);
    expect(cards.get(501)?.due).toBeGreaterThanOrEqual(nextPos);
    expect(cards.get(501)?.due).toBeLessThan(1_000_000);
    expect(cards.get(601)).toMatchObject({ due: 20, odue: 0, odid: 0 });
    expect(notes.get(700)?.fields).toEqual(['three', 'fields; here']);
    expect(notes.get(900)?.fields).toEqual(['one field', '']);
    const generated = [...cards.values()].filter((c) => c.nid === 800).map((c) => c.ord);
    expect(generated.sort()).toEqual([0, 1]);

    const basic = await notetype(services, 'Basic');
    const healthy = notes.get(100);
    const derived = await deriveFields(['healthy', 'fine'], basic);
    expect(healthy).toMatchObject({ sfld: derived.sfld, csum: derived.csum, searchText: derived.searchText });

    const stats = await all<DailyStats>('dailyStats');
    expect(stats).toHaveLength(1);
    expect(stats[0]?.count).toBe(1);
    expect(await all('undo')).toEqual([]);

    expect((await listBackups()).some((b) => b.kind === 'pre-bulk')).toBe(true);
    expect(progress.length).toBeGreaterThan(0);
    expect(progress.every((p) => p.phase === 'collection.check')).toBe(true);
  });

  it('finds nothing to fix on a second run', async () => {
    await call('collection.check', {});
    const second = (await call('collection.check', {})) as CheckReport;
    expect(second.fixed).toEqual(NOTHING);
    expect(second.rebuilt.notes).toBe(0);
  });

  it('can be cancelled between chunks', async () => {
    await expect(call('collection.check', {}, context([], 0))).rejects.toMatchObject({ code: 'CANCELLED' });
  });

  it('takes no parameters', async () => {
    await expect(call('collection.check', { x: 1 })).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});
