// TC-225 (plan IU-045, API-005): presets.list/get/save/clone/delete/assign/setFsrs, each undoable.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Deck, Preset } from '../../../src/domain/model/types';
import { methods } from '../../../src/worker/rpc/methods/presets';
import { methods as undoMethods } from '../../../src/worker/rpc/methods/undo';
import type { MethodContext } from '../../../src/worker/rpc/types';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { createReader } from '../../../src/worker/store/repo';
import { filteredDeck } from '../../scenarios/queue/fixtures';
import { config, deckOn, freshCollection, seed, servicesFor } from '../study/helpers';

const services = servicesFor('recall-presets');

function call<T = unknown>(method: string, params?: unknown): Promise<T> {
  const fn = methods[method] ?? undoMethods[method];
  if (!fn) throw new Error(`method ${method} missing`);
  return new Promise<T>((resolve) => {
    resolve(fn(params, { services } as MethodContext) as T);
  });
}

async function state(): Promise<{ presets: Preset[]; decks: Deck[]; fsrs: boolean }> {
  const reader = createReader(await collectionDb(services));
  return {
    presets: await reader.getAll('presets'),
    decks: await reader.getAll('decks'),
    fsrs: (await config(services)).fsrs,
  };
}

const confOf = (decks: Deck[], id: number): number | undefined => {
  const deck = decks.find((d) => d.id === id);
  return deck && deck.dyn === 0 ? deck.conf : undefined;
};

interface GetResult {
  preset: Preset;
  decks: Array<{ id: number; name: string; presetId: number }>;
  fsrs: boolean;
}

beforeEach(async () => {
  await freshCollection(services);
  await seed(services, {
    decks: [
      deckOn(0, 30, 'Lang', 1),
      deckOn(0, 31, 'Lang::DE', 1),
      deckOn(0, 32, 'Math', 1),
      filteredDeck(40, 'Filtered'),
    ],
  });
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-225 presets', () => {
  it('lists presets with the decks that use them; get returns the preset, the normal decks and the FSRS switch', async () => {
    await expect(call('presets.list')).resolves.toEqual([
      {
        id: 1,
        name: 'Default',
        decks: [
          { id: 1, name: 'Default' },
          { id: 30, name: 'Lang' },
          { id: 31, name: 'Lang::DE' },
          { id: 32, name: 'Math' },
        ],
      },
    ]);
    const got = await call<GetResult>('presets.get', { presetId: 1 });
    expect(got.preset).toMatchObject({ id: 1, name: 'Default', new: { perDay: 20 } });
    expect(got.decks.map((d) => d.id)).toEqual([1, 30, 31, 32]);
    expect(got.fsrs).toBe(false);
    await expect(call('presets.get', { presetId: 99 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('creates a preset from the defaults and clones an existing one', async () => {
    const { preset: base } = await call<GetResult>('presets.get', { presetId: 1 });
    await call('presets.save', { preset: { ...base, new: { ...base.new, perDay: 5 } } });
    const added = await call<Preset>('presets.clone', { name: 'Fresh' });
    expect(added).toMatchObject({ name: 'Fresh', new: { perDay: 20 } });
    expect(added.id).not.toBe(1);
    const cloned = await call<Preset>('presets.clone', { presetId: 1, name: 'Copy' });
    expect(cloned).toMatchObject({ name: 'Copy', new: { perDay: 5 } });
    expect((await state()).presets.map((p) => p.name).sort()).toEqual(['Copy', 'Default', 'Fresh']);
  });

  it('saves a valid preset (rename included) and stamps mod; invalid values are VALIDATION with all field errors', async () => {
    const { preset } = await call<GetResult>('presets.get', { presetId: 1 });
    const saved = await call<{ preset: Preset; warnings: unknown[] }>('presets.save', {
      preset: { ...preset, name: 'Main', rev: { ...preset.rev, hardFactor: 2.5 } },
    });
    expect(saved.preset.name).toBe('Main');
    expect(saved.preset.mod).toBeGreaterThan(0);
    expect(saved.warnings).toEqual([{ field: 'rev.hardFactor', message: 'unusual' }]);

    const before = await state();
    const error = await call('presets.save', {
      preset: { ...preset, desiredRetention: 0.5, new: { ...preset.new, delays: [] } },
    }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'VALIDATION', details: { field: 'new.delays' } });
    expect(
      (error as { details: { errors: Array<{ field: string }> } }).details.errors.map((e) => e.field).sort(),
    ).toEqual(['desiredRetention', 'new.delays']);
    expect(await state()).toEqual(before);
    await expect(call('presets.save', { preset: { ...preset, id: 99 } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('assigns a preset to several decks; filtered and unknown decks are refused', async () => {
    const { id } = await call<Preset>('presets.clone', { name: 'Lang' });
    await expect(call('presets.assign', { presetId: id, deckIds: [30, 31] })).resolves.toEqual({ changed: 2 });
    const { decks } = await state();
    expect([confOf(decks, 30), confOf(decks, 31), confOf(decks, 32)]).toEqual([id, id, 1]);
    const list = await call<Array<{ id: number; decks: Array<{ id: number }> }>>('presets.list');
    expect(list.find((p) => p.id === id)?.decks.map((d) => d.id)).toEqual([30, 31]);

    const before = await state();
    await expect(call('presets.assign', { presetId: id, deckIds: [32, 40] })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'deckIds' },
    });
    await expect(call('presets.assign', { presetId: id, deckIds: [999] })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call('presets.assign', { presetId: 999, deckIds: [32] })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await state()).toEqual(before);
  });

  it('deleting a preset moves its decks to the default preset; the default preset cannot be deleted', async () => {
    const { id } = await call<Preset>('presets.clone', { name: 'Lang' });
    await call('presets.assign', { presetId: id, deckIds: [30, 31] });
    await expect(call('presets.delete', { presetId: id })).resolves.toEqual({ decksMoved: 2 });
    const { presets, decks } = await state();
    expect(presets.map((p) => p.id)).toEqual([1]);
    expect([confOf(decks, 30), confOf(decks, 31)]).toEqual([1, 1]);
    await expect(call('presets.delete', { presetId: 1 })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'presetId' },
    });
    await expect(call('presets.delete', { presetId: 999 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('setFsrs switches config.fsrs', async () => {
    await expect(call('presets.setFsrs', { enabled: true })).resolves.toEqual({ fsrs: true });
    expect((await state()).fsrs).toBe(true);
    expect((await call<GetResult>('presets.get', { presetId: 1 })).fsrs).toBe(true);
    await expect(call('presets.setFsrs', { enabled: 'yes' })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'enabled' },
    });
  });

  it('every command is undoable with its own label', async () => {
    const start = await state();
    const { preset } = await call<GetResult>('presets.get', { presetId: 1 });
    const steps: Array<[string, () => Promise<unknown>]> = [
      ['presets.save', () => call('presets.save', { preset: { ...preset, name: 'Main' } })],
      ['presets.clone', () => call('presets.clone', { presetId: 1, name: 'Copy' })],
      [
        'presets.assign',
        async () => {
          const copy = (await state()).presets.find((p) => p.name === 'Copy');
          return call('presets.assign', { presetId: copy?.id, deckIds: [30] });
        },
      ],
      [
        'presets.delete',
        async () => {
          const copy = (await state()).presets.find((p) => p.name === 'Copy');
          return call('presets.delete', { presetId: copy?.id });
        },
      ],
      ['presets.setFsrs', () => call('presets.setFsrs', { enabled: true })],
    ];
    const snapshots = [];
    for (const [, run] of steps) {
      snapshots.push(await state());
      await run();
    }
    for (const [label] of [...steps].reverse()) {
      await expect(call('undo')).resolves.toMatchObject({ label });
      expect(await state()).toEqual(snapshots.pop());
    }
    expect(await state()).toEqual(start);
  });

  it('a command that changes nothing writes no undo entry', async () => {
    await call('presets.setFsrs', { enabled: false });
    await call('presets.assign', { presetId: 1, deckIds: [30] });
    await expect(call('undo.peek')).resolves.toBeNull();
  });
});
