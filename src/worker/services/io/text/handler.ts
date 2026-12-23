// io kind 'text' (spec §8.6, FR-022, FR-023): CSV/TSV import.inspect and import.run, TSV export.run.
import type { IoHandler } from '../../../rpc/io-handler';
import { exportText } from './export';
import { importText, inspectText } from './import';
import { exportOptions } from './options';

const TEXT_NAME = /\.(?:csv|tsv|txt)$/i;
const SNIFF_BYTES = 4096;

/** Text files by name; unnamed or other files if their first bytes look like text (no NUL, not a ZIP). */
async function looksLikeText(file: Blob & { name?: string }): Promise<boolean> {
  if (file.name !== undefined && TEXT_NAME.test(file.name)) return true;
  const bytes = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return false;
  return !bytes.includes(0);
}

export const handler: IoHandler = {
  // Below 'backup' (10): a .rekal or .recall file or a ZIP is never read as text.
  priority: 0,
  detect: looksLikeText,
  inspect: (params, ctx) => inspectText(params, ctx),
  run: (params, ctx) => importText(params, ctx),
  export: (params, ctx) => exportText(exportOptions(params), ctx),
};
