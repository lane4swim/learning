// Streaming ZIP adapter over fflate (§7.6): entries are written one after another and every
// output chunk goes to `write` as soon as fflate produces it, so the archive is never held as
// a whole. JSON entries are deflated, media are stored (§8.5).
import { Zip, ZipDeflate, ZipPassThrough } from 'fflate';

export interface ZipEntryWriter {
  push(chunk: Uint8Array): void;
  end(): void;
}

export interface ZipStream {
  entry(name: string, method: 'deflate' | 'store'): ZipEntryWriter;
  /** Writes the central directory. */
  end(): void;
}

export function createZipStream(write: (chunk: Uint8Array) => void, mtime: Date): ZipStream {
  let failure: Error | null = null;
  const zip = new Zip((error, chunk) => {
    if (error) failure = error;
    else write(chunk);
  });
  const check = (): void => {
    if (failure) throw failure;
  };
  return {
    entry(name, method) {
      const file = method === 'deflate' ? new ZipDeflate(name, { level: 6 }) : new ZipPassThrough(name);
      file.mtime = mtime;
      zip.add(file);
      check();
      return {
        push(chunk) {
          if (chunk.length > 0) file.push(chunk, false);
          check();
        },
        end() {
          file.push(new Uint8Array(0), true);
          check();
        },
      };
    },
    end() {
      zip.end();
      check();
    },
  };
}
