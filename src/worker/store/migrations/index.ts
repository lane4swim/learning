// Collection migrations. Add a schema version by adding vN.ts here and to MIGRATIONS in ../schema.ts.
import type { IDBPDatabase } from 'idb';
import type { Progress } from '../../../shared/rpc';
import { MIGRATIONS } from '../schema';
import { preUpgradeHooks } from './hooks';
import { prepareDatabase } from './runner';

export { registerPreUpgradeHook } from './hooks';
export type { Migration, PreUpgradeHook, PreUpgradeInfo } from './runner';

/** Opens the collection database, upgrading and migrating it first if it is older (§8.9, FR-114). */
export function prepareCollection(
  name: string,
  options: { onProgress?: (progress: Progress) => void } = {},
): Promise<IDBPDatabase> {
  return prepareDatabase(name, { migrations: MIGRATIONS, hooks: preUpgradeHooks(), ...options });
}
