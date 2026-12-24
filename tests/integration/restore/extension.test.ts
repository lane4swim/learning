// D-74 (IU-051): backups are written as .rekal; .recall files from before stay readable. The
// backup io handler claims both extensions, so a damaged backup is reported as a backup, not read
// as text, whichever name it has.
import 'fake-indexeddb/auto';
import { unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { closeCollectionDb } from '../../../src/worker/services/collection';
import { call, ctxFor, fileOf, newProfile } from './helpers';

afterEach(() => {
  closeCollectionDb();
});

const FIXTURE = new Uint8Array(readFileSync(new URL('../../fixtures/backup/v1/basic.recall', import.meta.url)));

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'resolved';
  } catch (error) {
    return (error as { code?: string }).code ?? 'unknown';
  }
}

describe('backup files .rekal, older .recall still read (D-74)', () => {
  it('writes the backup as rekal-backup-YYYY-MM-DD-HHmm.rekal', async () => {
    const profile = await newProfile();
    const result = await call<{ fileName: string }>('export.run', { kind: 'backup' }, ctxFor(profile.services));
    expect(result.fileName).toMatch(/^rekal-backup-\d{4}-\d{2}-\d{2}-\d{4}\.rekal$/);
  });

  it('restores the same backup named .rekal or .recall', async () => {
    for (const name of ['basic.rekal', 'basic.recall', 'BASIC.REKAL']) {
      const profile = await newProfile();
      const inspected = await call<{ kind: string }>(
        'import.inspect',
        { file: fileOf(FIXTURE, name) },
        ctxFor(profile.services),
      );
      expect(inspected.kind).toBe('backup');
      closeCollectionDb();
    }
  });

  it('restores the real-device checklist backup docs/release/checklist-r1.rekal (TC-073…TC-075)', async () => {
    const bytes = new Uint8Array(readFileSync(new URL('../../../docs/release/checklist-r1.rekal', import.meta.url)));
    const profile = await newProfile();
    const report = await call<{ counts: Record<string, number>; warnings: unknown[] }>(
      'import.run',
      { kind: 'backup', file: fileOf(bytes, 'checklist-r1.rekal') },
      ctxFor(profile.services),
    );
    expect(report.counts).toEqual({ notes: 8, cards: 8, revlog: 0, media: 3 });
    expect(report.warnings).toEqual([]);
    // The math card (TC-075 addendum): inline TeX on the front, display TeX on the back.
    const zip = unzipSync(bytes);
    const notes = new TextDecoder().decode(zip['notes.jsonl']);
    expect(notes).toContain('\\\\(e^{i\\\\pi} + 1 = 0\\\\)');
    expect(notes).toContain('\\\\[\\\\int_0^1 x\\\\,dx = \\\\tfrac12\\\\]');
  });

  it('reports a damaged .rekal file as a damaged backup, as it does for .recall', async () => {
    const profile = await newProfile();
    const damaged = new TextEncoder().encode('front,back\n');
    const inspect = (name: string) =>
      call<{ kind: string }>('import.inspect', { file: fileOf(damaged, name) }, ctxFor(profile.services));
    const asRecall = await failure(inspect('damaged.recall'));
    expect(asRecall).not.toBe('resolved');
    expect(await failure(inspect('damaged.rekal'))).toBe(asRecall);
    // The same bytes named .csv are text.
    expect((await inspect('notes.csv')).kind).toBe('text');
  });
});
