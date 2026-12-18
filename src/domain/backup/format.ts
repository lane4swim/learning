// Backup format version 1 (§8.5, ADR-011): constants, entry names, manifest shape and file name.

export const FORMAT = 'recall-backup';
export const FORMAT_VERSION = 1;

export const ENTRY = {
  manifest: 'manifest.json',
  collection: 'collection.json',
  notes: 'notes.jsonl',
  cards: 'cards.jsonl',
  revlog: 'revlog.jsonl',
} as const;

/** The JSON Lines entry of each record store, in file order. */
export const LINE_ENTRIES = [
  ['notes', ENTRY.notes],
  ['cards', ENTRY.cards],
  ['revlog', ENTRY.revlog],
] as const;

export const MEDIA_PREFIX = 'media/';
export const mediaEntry = (name: string): string => `${MEDIA_PREFIX}${name}`;

export interface FileInfo {
  size: number;
  sha256: string;
}

export interface Manifest {
  format: typeof FORMAT;
  formatVersion: number;
  /** ISO 8601, UTC. */
  createdAt: string;
  app: { version: string; commit: string };
  collectionId: string;
  scope: 'collection';
  includesMedia: boolean;
  counts: { notes: number; cards: number; revlog: number; media: number };
  /** Every entry except manifest.json, in file order. */
  files: Record<string, FileInfo>;
}

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

/**
 * §8.5 file name `recall-backup-YYYY-MM-DD-HHmm.recall` in local time; `timezoneOffset` is in
 * minutes west of UTC (as Date#getTimezoneOffset).
 */
export function backupFileName(nowMs: number, timezoneOffset: number): string {
  const local = new Date(nowMs - timezoneOffset * 60_000);
  const date = `${String(local.getUTCFullYear())}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`;
  return `recall-backup-${date}-${pad(local.getUTCHours())}${pad(local.getUTCMinutes())}.recall`;
}
