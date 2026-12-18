// Media service (FR-052, FR-053, FR-136, API-009): stores files under normalised, de-duplicated
// names, cleans SVG files with the BR-056 rule before they are stored, and hands stored blobs to
// the page for the blob-URL fallback (FR-061).
import { isSvgName, mimeForName } from '../../domain/media/http';
import { normaliseMediaName, storedNameFor } from '../../domain/media/names';
import { cleanSvg, type RemovedKind } from '../../domain/media/svg';
import type { MediaFile } from '../../domain/model/types';
import { RecallError } from '../../shared/errors';
import type { WorkerServices } from '../rpc/types';
import { createReader, createRepo } from '../store/repo';
import { runCommand } from '../store/tx';
import { collectionDb } from './collection';

export interface AddMediaResult {
  storedName: string;
  /** Kinds of content removed from an SVG file (FR-136); empty for every other file. */
  removed: RemovedKind[];
}

export interface MediaBlob {
  name: string;
  blob: Blob;
  type: string;
}

/** Device inputs; tests replace them. */
export interface MediaEnv {
  now(): number;
}
const deviceEnv: MediaEnv = { now: () => Date.now() };

async function sha1Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Cleans an SVG file (BR-056). A file that is not UTF-8 or does not parse is refused. */
function cleanSvgBytes(name: string, bytes: Uint8Array): { bytes: Uint8Array<ArrayBuffer>; removed: RemovedKind[] } {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new RecallError('VALIDATION', `${name} is not a UTF-8 SVG file`);
  }
  const result = cleanSvg(text);
  if (!result.ok) {
    throw new RecallError('VALIDATION', `${name} is not a valid SVG file: ${result.message}`, {
      position: result.position,
    });
  }
  // An unchanged file is stored exactly as given; a cleaned one as the sanitiser wrote it.
  return result.removed.length === 0 && result.svg === text
    ? { bytes: Uint8Array.from(bytes), removed: [] }
    : { bytes: new TextEncoder().encode(result.svg), removed: result.removed };
}

/** API-009 media.add: `requested` is the caller's name, `bytes` the file content. */
export async function addMedia(
  services: Pick<WorkerServices, 'activeDatabase' | 'lock'>,
  requested: string,
  input: Uint8Array,
  env: MediaEnv = deviceEnv,
): Promise<AddMediaResult> {
  const name = normaliseMediaName(requested);
  if (name === '') throw new RecallError('VALIDATION', 'The media name is empty after normalising (FR-053)');

  // Hash, parse and clean before the transaction (§8.4.3 rule 2).
  const { bytes, removed } = isSvgName(name)
    ? cleanSvgBytes(name, input)
    : { bytes: Uint8Array.from(input), removed: [] };
  const sha1 = await sha1Hex(bytes);
  const db = await collectionDb(services);

  const storedName = await runCommand(db, ['media'], services.lock, async (tx) => {
    const repo = createRepo(tx);
    const byName = await repo.get('media', name);
    const sameContent = (await repo.getAllFromIndex('media', 'sha1', sha1)).map((f) => f.name);
    const target = storedNameFor(name, sha1, { byName, sameContent });
    if (target.write) {
      const file: MediaFile = {
        name: target.name,
        blob: new Blob([bytes], { type: mimeForName(target.name) }),
        sha1,
        size: bytes.length,
        mtime: Math.floor(env.now() / 1000),
      };
      await repo.put('media', file);
    }
    return target.name;
  });
  return { storedName, removed };
}

/** The stored file for the blob-URL fallback (FR-061); NOT_FOUND if there is none. */
export async function getMedia(services: Pick<WorkerServices, 'activeDatabase'>, name: string): Promise<MediaBlob> {
  const db = await collectionDb(services);
  const file = await createReader(db).get('media', name);
  if (!file) throw new RecallError('NOT_FOUND', `No media file ${name}`);
  return { name: file.name, blob: file.blob, type: mimeForName(file.name) };
}
