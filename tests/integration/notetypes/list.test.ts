// notetypes.list (API-006, read-only part added for the import mapping of IU-013, approved
// deviation): every note type with its id, name, kind and field names in field order.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { methods } from '../../../src/worker/rpc/methods/notetypes';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { ctxFor, newProfile } from '../restore/helpers';

afterEach(() => {
  closeCollectionDb();
});

describe('notetypes.list', () => {
  it('lists the stock note types with their fields, sorted by name', async () => {
    const { services } = await newProfile();
    const list = methods['notetypes.list'];
    if (!list) throw new Error('notetypes.list is not registered');
    const result = (await list({}, ctxFor(services))) as Array<{
      id: number;
      name: string;
      type: number;
      fields: string[];
    }>;
    expect(result.map((nt) => nt.name)).toEqual([...result.map((nt) => nt.name)].sort((a, b) => a.localeCompare(b)));
    expect(result.find((nt) => nt.name === 'Basic')).toMatchObject({ type: 0, fields: ['Front', 'Back'] });
    expect(result.find((nt) => nt.name === 'Cloze')).toMatchObject({ type: 1, fields: ['Text', 'Back Extra'] });
    // IU-043 adds the note count (FR-035).
    expect(Object.keys(result[0] ?? {}).sort()).toEqual(['fields', 'id', 'name', 'notes', 'type']);
  });

  it('rejects params that are not an object', async () => {
    const { services } = await newProfile();
    await expect(Promise.resolve().then(() => methods['notetypes.list']?.(5, ctxFor(services)))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});
