// TC-172 = TC-046 (CSV): cancelling a 30k-row import halfway leaves the collection unchanged
// (FR-018, AC-IU-010-4). Plan IU-010.
import { afterEach, describe, expect, it } from 'vitest';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { contextFor, freshCollection, idOfDeck, idOfNotetype, runImport, snapshot, textFile } from './helpers';

afterEach(() => {
  closeCollectionDb();
});

const ROWS = 30_000;

describe('TC-172 cancelling a CSV import', () => {
  it('at 50 % of the write phase: no note, card, deck or position change remains', { timeout: 120_000 }, async () => {
    const services = await freshCollection('recall-tc172');
    const before = await snapshot(services);
    const lines = ['#deck column:3'];
    for (let i = 0; i < ROWS; i += 1)
      lines.push(`question ${String(i)}\tanswer ${String(i)}\tBig::Deck ${String(i % 7)}`);
    const ctx = contextFor(services, (p) => p.phase === 'import.write' && p.done >= p.total / 2);

    const error = (await runImport(ctx, textFile(lines.join('\n'), 'big.tsv'), {
      notetypeId: idOfNotetype(before, 'Basic'),
      deckId: idOfDeck(before, 'Default'),
    }).catch((e: unknown) => e)) as { code?: string };

    expect(error.code).toBe('CANCELLED');
    const writes = ctx.events.filter((e) => e.phase === 'import.write');
    expect(writes.at(-1)).toMatchObject({ total: ROWS });
    expect(writes.at(-1)?.done).toBeGreaterThanOrEqual(ROWS / 2);
    expect(writes.at(-1)?.done).toBeLessThan(ROWS);
    expect(await snapshot(services)).toEqual(before);
  });

  it('during parsing: nothing is written', async () => {
    const services = await freshCollection('recall-tc172-parse');
    const before = await snapshot(services);
    const text = Array.from({ length: 5000 }, (_, i) => `q${String(i)},a`).join('\n');
    const ctx = contextFor(services, (p) => p.phase === 'import.read');
    const error = (await runImport(ctx, textFile(text), {
      notetypeId: idOfNotetype(before, 'Basic'),
      deckId: idOfDeck(before, 'Default'),
    }).catch((e: unknown) => e)) as { code?: string };
    expect(error.code).toBe('CANCELLED');
    expect(await snapshot(services)).toEqual(before);
  });
});
