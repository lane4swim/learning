// TC-053 (BR-066): a restore interrupted by killing the tab before or after the pointer switch
// leaves a consistent collection; the next start removes the leftover database. Runs against a
// `--mode e2e` build: window.__recall reaches the worker, and the restore option `e2eHalt` stops
// the restore at the switch and announces it on the BroadcastChannel `recall-e2e`. Plan IU-016.
import { expect, test, type Page } from '@playwright/test';
import { FIXTURE_DATA, FIXTURE_OPTIONS } from '../../tools/gen-backup-fixture/fixture';
import { backupBytes } from '../fixtures/malicious/backup/build';

// window.__recall is declared globally by tests/e2e/durability.spec.ts.

interface Visible {
  collections: string[];
  pointer: string | null;
  stats: { notes: number; cards: number };
}

async function start(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__recall !== undefined);
}

function visible(page: Page): Promise<Visible> {
  return page.evaluate(async () => {
    // collection.open answers once the worker is ready, so recall-meta exists by then.
    const opened = (await window.__recall?.call('collection.open')) as { stats: { notes: number; cards: number } };
    const names = (await indexedDB.databases()).map((d) => d.name ?? '');
    const collections = names.filter((n) => n.startsWith('recall-') && n !== 'recall-meta' && n !== 'recall-backups');
    const pointer = await new Promise<string | null>((resolve, reject) => {
      const open = indexedDB.open('recall-meta');
      open.onerror = () => {
        reject(open.error ?? new Error('recall-meta'));
      };
      open.onsuccess = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains('pointer')) {
          db.close();
          resolve(null);
          return;
        }
        const get = db.transaction('pointer').objectStore('pointer').get('active');
        get.onsuccess = () => {
          db.close();
          resolve((get.result as { db?: string } | undefined)?.db ?? null);
        };
      };
    });
    return {
      collections: collections.sort(),
      pointer,
      stats: { notes: opened.stats.notes, cards: opened.stats.cards },
    };
  });
}

/**
 * Starts a restore that stops at `halt`, waits until it stops there, then kills the worker.
 * Returns the halt message, or how the restore ended if it ended without stopping.
 */
function restoreAndKill(page: Page, bytes: number[], halt: 'beforeSwitch' | 'afterSwitch'): Promise<unknown> {
  return page.evaluate(
    async ({ bytes, halt }) => {
      const hook = window.__recall;
      if (!hook) throw new Error('no test hook');
      const channel = new BroadcastChannel('recall-e2e');
      const halted = new Promise<unknown>((resolve) => {
        channel.onmessage = (event: MessageEvent) => {
          resolve(event.data);
        };
      });
      const file = new File([Uint8Array.from(bytes)], 'backup.recall', { type: 'application/zip' });
      const ended = hook.call('import.run', { kind: 'backup', file, options: { e2eHalt: halt } }).then(
        (report) => ({ endedWith: report }),
        (error: unknown) => ({ failedWith: error instanceof Error ? error.message : JSON.stringify(error) }),
      );
      const first = await Promise.race([halted, ended]);
      channel.close();
      hook.terminate();
      return first;
    },
    { bytes, halt },
  );
}

let backup: number[];
test.beforeAll(async () => {
  // Without media: WebKit's ephemeral test contexts refuse Blobs in IndexedDB.
  backup = [...(await backupBytes({ ...FIXTURE_DATA, media: [] }, { ...FIXTURE_OPTIONS, includeMedia: false }))];
});

test('TC-053 killed before the pointer switch: the old collection stays, the new database is removed', async ({
  page,
}) => {
  await start(page);
  const before = await visible(page);
  expect(before.collections).toHaveLength(1);
  expect(before.pointer).toBe(before.collections[0]);

  expect(await restoreAndKill(page, backup, 'beforeSwitch')).toEqual({ restoreHalted: 'beforeSwitch' });
  await page.reload();
  await page.waitForFunction(() => window.__recall !== undefined);

  expect(await visible(page)).toEqual(before);
});

test('TC-053 killed after the pointer switch: the new collection is active, the old database is removed', async ({
  page,
}) => {
  await start(page);
  const before = await visible(page);

  expect(await restoreAndKill(page, backup, 'afterSwitch')).toEqual({ restoreHalted: 'afterSwitch' });
  await page.reload();
  await page.waitForFunction(() => window.__recall !== undefined);

  const after = await visible(page);
  expect(after.collections).toHaveLength(1);
  expect(after.collections[0]).not.toBe(before.collections[0]);
  expect(after.pointer).toBe(after.collections[0]);
  expect(after.stats).toEqual({ notes: 3, cards: 4 });
});
