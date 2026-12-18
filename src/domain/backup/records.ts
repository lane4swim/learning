// Records as they are written to a backup (§8.5): unknown fields kept in `extra` return to the
// top level (BR-063), sync bookkeeping (`usn`) and the derived note fields are left out.
import type { CollectionStores } from '../model/types';

export type BackupStore = 'decks' | 'presets' | 'notetypes' | 'notes' | 'cards' | 'revlog';

/** Rebuilt on restore (BR-052, BR-061, BR-070), so never written. */
const DERIVED: Partial<Record<BackupStore, readonly string[]>> = { notes: ['sfld', 'csum', 'searchText'] };
const NEVER = ['usn', 'extra'];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function backupRecord<S extends BackupStore>(store: S, record: CollectionStores[S]): Record<string, unknown> {
  const raw = record as unknown as Record<string, unknown>;
  const skip = new Set([...NEVER, ...(DERIVED[store] ?? [])]);
  const out: Record<string, unknown> = {};
  if (isObject(raw.extra)) {
    for (const [key, value] of Object.entries(raw.extra)) if (!skip.has(key)) out[key] = value;
  }
  for (const [key, value] of Object.entries(raw)) if (!skip.has(key)) out[key] = value;
  return out;
}

/** One JSON Lines line (`\n` terminated). */
export function jsonLine(record: unknown): string {
  return `${JSON.stringify(record)}\n`;
}
