// Test-only methods for TC-114. Loaded only in builds made with `--mode e2e` (see src/worker/main.ts).
// Uses its own database `e2e-probe`, outside the recall-* namespace, so startup cleanup ignores it.
import type { IDBPDatabase } from 'idb';
import { RecallError } from '../../../shared/errors';
import { openDatabase } from '../../store/db';
import { runCommand } from '../../store/tx';
import type { MethodTable } from '../types';

let probe: Promise<IDBPDatabase> | undefined;
function db(): Promise<IDBPDatabase> {
  probe ??= openDatabase('e2e-probe', {
    version: 1,
    upgrade: (database) => database.createObjectStore('probe', { keyPath: 'id' }),
  });
  return probe;
}

function record(params: unknown): { id: string } {
  if (typeof params === 'object' && params !== null && 'id' in params && typeof params.id === 'string') {
    return params as { id: string };
  }
  throw new RecallError('VALIDATION', 'id is required', { field: 'id' });
}

export const methods: MethodTable = {
  'e2e.put': async (params, ctx) => {
    const value = record(params);
    await runCommand(await db(), ['probe'], ctx.services.lock, (tx) => tx.objectStore('probe').put(value));
    return { stored: value.id };
  },
  'e2e.get': async (params) => {
    const value: unknown = await (await db()).get('probe', record(params).id);
    return value ?? null;
  },
};
