// Blob storage probe (FR-052, IOS-01). WebKit refuses Blobs in IndexedDB in Private Browsing
// ("Error preparing Blob/File data to be stored in object store"), so media.add would fail.
// The probe puts a tiny Blob into the media store and always aborts, so nothing is written.
import type { IDBPDatabase } from 'idb';

const PROBE_NAME = '\u0000recall-blob-probe';

/** True if this browser can store a Blob in the collection's media store. */
export async function probeBlobStorage(db: IDBPDatabase): Promise<boolean> {
  const tx = db.transaction('media', 'readwrite');
  tx.done.catch(() => undefined);
  try {
    await tx.store.put({ name: PROBE_NAME, blob: new Blob(['x']), sha1: '', size: 1, mtime: 0 });
    return true;
  } catch {
    return false;
  } finally {
    try {
      tx.abort();
    } catch {
      // Already aborted by the failed request.
    }
  }
}
