// TC-187 for DS-02 (plan IU-015, spec §14.2): the committed DS-02 backup is what the generator
// writes, its counts match §14.2 (5k notes, 3 presets, subdecks, mixed states, 50k revlog), and it
// restores and passes the restore's integrity check.
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import type { Card, Deck, Preset } from '../../../src/domain/model/types';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { DS02, datasetBytes } from '../../../tools/gen-collections/collection';
import { call, ctxFor, dump, fileOf, newProfile } from '../restore/helpers';

const DS02_FILE = 'tests/fixtures/ds02/ds02.recall';
const committed = () => new Uint8Array(readFileSync(DS02_FILE));

afterEach(() => {
  closeCollectionDb();
});

describe('TC-187 DS-02', () => {
  it('the committed backup equals the generator output, entry by entry', async () => {
    const generated = unzipSync((await datasetBytes(DS02)).bytes);
    const stored = unzipSync(committed());
    expect(Object.keys(stored)).toEqual(Object.keys(generated));
    for (const [name, bytes] of Object.entries(generated)) {
      expect(Buffer.from(stored[name] ?? []).equals(Buffer.from(bytes)), name).toBe(true);
    }
  });

  it('has the content of §14.2', () => {
    const entries = unzipSync(committed());
    const manifest = JSON.parse(strFromU8(entries['manifest.json'] ?? new Uint8Array())) as {
      counts: Record<string, number>;
    };
    expect(manifest.counts).toMatchObject({ notes: 5000, revlog: 50_000, media: 0 });
    const collection = JSON.parse(strFromU8(entries['collection.json'] ?? new Uint8Array())) as {
      decks: Deck[];
      presets: Preset[];
    };
    expect(collection.presets).toHaveLength(3);
    expect(collection.decks.filter((d) => d.name.split('::').length >= 3).length).toBeGreaterThanOrEqual(2);
    const cards = strFromU8(entries['cards.jsonl'] ?? new Uint8Array())
      .split('\n')
      .filter((l) => l !== '')
      .map((l) => JSON.parse(l) as Card);
    // Mixed states: every type and every queue, flags and FSRS states.
    expect(new Set(cards.map((c) => c.type))).toEqual(new Set([0, 1, 2, 3]));
    expect(new Set(cards.map((c) => c.queue))).toEqual(new Set([-3, -1, 0, 1, 2, 3]));
    expect(cards.some((c) => c.flags > 0)).toBe(true);
    expect(cards.some((c) => c.fsrs !== undefined)).toBe(true);
  });

  it('restores and passes the integrity check; the counts match the manifest', async () => {
    const profile = await newProfile();
    const report = await call<{ counts: Record<string, number> }>(
      'import.run',
      { kind: 'backup', file: fileOf(committed()) },
      ctxFor(profile.services),
    );
    expect(report.counts).toMatchObject({ notes: 5000, revlog: 50_000 });
    closeCollectionDb();
    const records = await dump(profile.services.activeDatabase ?? '');
    expect(records.notes).toHaveLength(5000);
    expect(records.revlog).toHaveLength(50_000);
    expect(records.presets).toHaveLength(3);
    expect(records.dailyStats?.length).toBeGreaterThan(0);
  }, 120_000);
});
