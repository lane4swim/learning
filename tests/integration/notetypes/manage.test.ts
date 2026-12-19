// TC-223 (plan IU-043, FR-035, FR-036, §11.3, FR-117): clone from stock or an existing type, list
// with note counts, undo rules of save, delete with a pre-destructive backup.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Notetype } from '../../../src/domain/model/types';
import { methods as backupMethods } from '../../../src/worker/rpc/methods/backup';
import { resetAutoBackup } from '../../../src/worker/services/autoBackup';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import type { BackupMeta } from '../../../src/worker/store/backups';
import { ctxFor, newProfile, type Profile } from '../restore/helpers';
import { addNote, call, records, stockType } from './helpers';

let profile: Profile;

beforeEach(async () => {
  profile = await newProfile();
  resetAutoBackup();
});
afterEach(() => {
  closeCollectionDb();
});

const services = () => profile.services;
const get = (id: number) => call<Notetype>(services(), 'notetypes.get', { notetypeId: id });

describe('TC-223 clone and list', () => {
  it('clones a stock type and an existing type with new ids as independent copies', async () => {
    const fromStock = await call<Notetype>(services(), 'notetypes.clone', { stock: 'Cloze' });
    expect(fromStock).toMatchObject({ name: 'Cloze copy', type: 1 });
    expect(fromStock.flds.map((f) => f.name)).toEqual(['Text', 'Back Extra']);
    const basic = await stockType(services(), 'Basic');
    expect(fromStock.id).not.toBe(basic.id);

    const copy = await call<Notetype>(services(), 'notetypes.clone', { notetypeId: basic.id, name: 'Mine' });
    expect(copy).toMatchObject({ name: 'Mine', css: basic.css, tmpls: basic.tmpls, flds: basic.flds });
    await call(services(), 'notetypes.save', { notetype: { ...copy, css: '.card { color: red; }' } });
    expect((await get(basic.id)).css).toBe(basic.css);
    const again = await call<Notetype>(services(), 'notetypes.clone', { notetypeId: basic.id });
    expect(again.name).toBe('Basic copy');
    expect((await call<Notetype>(services(), 'notetypes.clone', { notetypeId: basic.id })).name).toBe('Basic copy 2');
  });

  it('refuses an unknown source', async () => {
    await expect(call(services(), 'notetypes.clone', { notetypeId: 123 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call(services(), 'notetypes.clone', { stock: 'Nope' })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'stock' },
    });
    await expect(call(services(), 'notetypes.clone', {})).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('lists note types with their note counts', async () => {
    const basic = await stockType(services(), 'Basic');
    await addNote(services(), basic.id, ['a', '1']);
    await addNote(services(), basic.id, ['b', '2']);
    const list = await call<Array<{ id: number; name: string; notes: number }>>(services(), 'notetypes.list', {});
    expect(list.find((t) => t.id === basic.id)?.notes).toBe(2);
    expect(list.find((t) => t.name === 'Cloze')?.notes).toBe(0);
  });
});

describe('TC-223 undo rules', () => {
  it('CSS and template text changes are undoable; structure changes clear the undo stack', async () => {
    const basic = await stockType(services(), 'Basic');
    await addNote(services(), basic.id, ['a', '1']);
    await call(services(), 'notetypes.save', { notetype: { ...basic, css: '.card {}' } });
    await expect(call(services(), 'undo.peek')).resolves.toEqual({ label: 'notetypes.save' });
    await call(services(), 'undo');
    expect((await get(basic.id)).css).toBe(basic.css);

    const [front, back] = basic.flds;
    if (!front || !back) throw new Error('fields missing');
    await call(services(), 'notetypes.save', { notetype: { ...basic, flds: [back, front] } });
    await expect(call(services(), 'undo.peek')).resolves.toBeNull();
  });
});

describe('TC-223 delete', () => {
  it('deletes the type with its notes and cards after a pre-destructive backup', async () => {
    const basic = await stockType(services(), 'Basic');
    const keep = await stockType(services(), 'Cloze');
    await addNote(services(), basic.id, ['a', '1']);
    await addNote(services(), keep.id, ['{{c1::x}}', '']);
    const result = await call(services(), 'notetypes.delete', { notetypeId: basic.id }, ctxFor(services()));
    expect(result).toEqual({ notes: 1, cards: 1 });
    const after = await records(services());
    expect(after.notetypes.some((t) => t.id === basic.id)).toBe(false);
    expect(after.notes.map((n) => n.mid)).toEqual([keep.id]);
    expect(after.cards).toHaveLength(1);
    const backups = (await backupMethods['backup.list']?.({}, ctxFor(services()))) as BackupMeta[];
    expect(backups.map((b) => b.kind)).toContain('pre-bulk');
    await expect(call(services(), 'undo.peek')).resolves.toBeNull();
  });

  it('refuses to delete the last note type and unknown ids', async () => {
    const all = (await records(services())).notetypes;
    for (const nt of all.slice(1))
      await call(services(), 'notetypes.delete', { notetypeId: nt.id }, ctxFor(services()));
    const last = all[0];
    if (!last) throw new Error('no note type');
    await expect(
      call(services(), 'notetypes.delete', { notetypeId: last.id }, ctxFor(services())),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { field: 'notetypeId' },
    });
    await expect(call(services(), 'notetypes.delete', { notetypeId: 999 }, ctxFor(services()))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
