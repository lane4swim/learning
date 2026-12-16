// Post-build step (spec §13.2): GitHub Pages serves 404.html for unknown paths, so a first visit
// to a deep link gets a byte-identical copy of index.html and the app starts there.
import { copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** @param {string} outDir */
export function postbuild(outDir) {
  copyFileSync(join(outDir, 'index.html'), join(outDir, '404.html'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  postbuild(process.argv[2] ?? 'dist');
}
