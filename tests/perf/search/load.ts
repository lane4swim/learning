// Loads DS-06 (without revlog) into a bench IndexedDB database with the app's schema, deriving
// sfld and searchText as a restore does. Shared by the bench page (TC-188, TC-054).
import type { IDBPDatabase } from 'idb';
import { searchText, sortField } from '../../../src/domain/model/derive';
import type { CollectionStores, Notetype } from '../../../src/domain/model/types';
import { prepareCollection } from '../../../src/worker/store/migrations';
import { DS06, dataset, type DatasetSpec } from '../../../tools/gen-collections/collection';

const LOADED_KEY = 'bench-loaded';

export async function openBench(
  name = 'recall-bench-ds06',
  spec: DatasetSpec = DS06,
  log: (line: string) => void = () => undefined,
): Promise<IDBPDatabase> {
  const db = await prepareCollection(name);
  if (await db.get('meta', LOADED_KEY)) return db;
  const { source } = dataset(spec);
  const meta = await source.meta();
  await db.put('meta', { key: 'config', value: meta.config });
  const notetypes = new Map<number, Notetype>();
  for (const store of ['decks', 'presets', 'notetypes', 'notes', 'cards'] as const) {
    let count = 0;
    for await (const chunk of source.records(store)) {
      const tx = db.transaction(store, 'readwrite');
      for (const record of chunk) {
        let value: unknown = record;
        if (store === 'notetypes') notetypes.set((record as Notetype).id, record as Notetype);
        if (store === 'notes') {
          const note = record as CollectionStores['notes'];
          const sortf = notetypes.get(note.mid)?.sortf ?? 0;
          value = { ...note, sfld: sortField(note.fields, sortf), searchText: searchText(note.fields) };
        }
        void tx.store.put(value);
      }
      await tx.done;
      count += chunk.length;
    }
    log(`${store}: ${String(count)}`);
  }
  await db.put('meta', { key: LOADED_KEY, value: true });
  return db;
}
