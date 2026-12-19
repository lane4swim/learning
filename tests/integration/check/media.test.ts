// TC-246 (AC-IU-049-2; FR-054, API-010): media.check lists missing files (with the notes that
// reference them) and unused files; media.deleteUnused deletes only files that are still unused,
// after an automatic backup. Plan IU-049.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MediaFile, Notetype } from '../../../src/domain/model/types';
import { methods } from '../../../src/worker/rpc/methods/check';
import type { MethodContext } from '../../../src/worker/rpc/types';
import { listBackups } from '../../../src/worker/services/autoBackup';
import { closeCollectionDb, collectionDb } from '../../../src/worker/services/collection';
import { createReader, createRepo } from '../../../src/worker/store/repo';
import { runCommand } from '../../../src/worker/store/tx';
import { cardOf, freshCollection, note, notetype, seed, servicesFor } from '../study/helpers';

const services = servicesFor('recall-check-media');

const context = (): MethodContext => ({
  services,
  signal: new AbortController().signal,
  progress: () => undefined,
  throwIfCancelled: () => undefined,
});

function call(name: string, params: unknown): Promise<unknown> {
  const method = methods[name];
  if (!method) throw new Error(`${name} is not registered`);
  return Promise.resolve().then(() => method(params, context()));
}

const file = (name: string): MediaFile => ({ name, blob: new Blob([name]), sha1: name, size: name.length, mtime: 1 });

async function stored(): Promise<string[]> {
  return (await createReader(await collectionDb(services)).getAll('media')).map((m) => m.name).sort();
}

let basic: Notetype;

beforeEach(async () => {
  await freshCollection(services);
  basic = await notetype(services, 'Basic');
  await seed(services, {
    notes: [
      note(100, basic.id, ['<img src="used.png">', '[sound:sound.mp3]']),
      note(200, basic.id, ['<img src="missing.png">', 'x']),
      note(300, basic.id, ['<img src="missing.png"><img src="other%20missing.jpg">', 'x']),
      note(400, basic.id, ['<img src="https://example.org/remote.png">', 'x']),
    ],
    cards: [100, 200, 300, 400].map((nid) => cardOf(nid + 1, nid, 1, 'new', 1)),
  });
  const db = await collectionDb(services);
  await runCommand(db, ['media', 'notetypes'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    for (const name of ['used.png', 'sound.mp3', 'template.png', 'font.woff', '_kept.css', 'unused.jpg', 'later.gif']) {
      await repo.put('media', file(name));
    }
    const tmpls = basic.tmpls.map((t, i) => (i === 0 ? { ...t, qfmt: `${t.qfmt}<img src="template.png">` } : t));
    await repo.put('notetypes', { ...basic, tmpls, css: `${basic.css}\n@font-face { src: url("font.woff"); }` });
  });
});
afterEach(() => {
  closeCollectionDb();
});

describe('TC-246 media.check and media.deleteUnused (AC-IU-049-2)', () => {
  it('lists missing files with their notes and unused files', async () => {
    await expect(call('media.check', {})).resolves.toEqual({
      missing: [
        { name: 'missing.png', noteIds: [200, 300] },
        { name: 'other missing.jpg', noteIds: [300] },
      ],
      unused: ['later.gif', 'unused.jpg'],
    });
  });

  it('deletes only the names that are still unused, after an automatic backup', async () => {
    const { unused } = (await call('media.check', {})) as { unused: string[] };
    // A note starts using later.gif between the check and the delete.
    await seed(services, { notes: [note(500, basic.id, ['<img src="later.gif">', 'x'])] });
    await expect(call('media.deleteUnused', { names: [...unused, 'used.png', 'nope.png'] })).resolves.toEqual({
      deleted: 1,
    });
    expect(await stored()).toEqual(['_kept.css', 'font.woff', 'later.gif', 'sound.mp3', 'template.png', 'used.png']);
    expect((await listBackups()).some((b) => b.kind === 'pre-bulk')).toBe(true);
    await expect(call('media.check', {})).resolves.toMatchObject({ unused: [] });
  });

  it('validates its parameters', async () => {
    await expect(call('media.check', { x: 1 })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(call('media.deleteUnused', {})).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(call('media.deleteUnused', { names: [1] })).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});
