// Licence check (ADR-008, SEC-007): every installed package must carry an
// AGPL-3.0-compatible licence. Reads package-lock.json (lockfile v3 records licences).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** SPDX ids accepted in an AGPL-3.0-or-later project. */
export const ALLOWED = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  '0BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'Zlib',
  'Unlicense',
  'CC0-1.0',
  'BlueOak-1.0.0',
  'Python-2.0',
  'MPL-2.0',
  'LGPL-2.1-or-later',
  'LGPL-3.0-or-later',
  'LGPL-3.0-only',
  'GPL-3.0-or-later',
  'GPL-3.0-only',
  'AGPL-3.0-or-later',
  'AGPL-3.0-only',
  // Data-only licence of caniuse-lite (browser support tables used at build time).
  'CC-BY-4.0',
]);

/**
 * Evaluates a simple SPDX expression: `A`, `(A OR B)`, `A AND B` (no nesting beyond one level).
 * @param {string} expr
 * @returns {boolean}
 */
export function isAllowed(expr) {
  const e = expr.trim().replace(/^\((.*)\)$/, '$1');
  if (/\sOR\s/.test(e)) return e.split(/\s+OR\s+/).some((part) => isAllowed(part));
  if (/\sAND\s/.test(e)) return e.split(/\s+AND\s+/).every((part) => isAllowed(part));
  return ALLOWED.has(e.replace(/\+$/, '-or-later'));
}

/**
 * @param {any} lock parsed package-lock.json
 * @returns {{name: string, version: string, license: string}[]} packages that are not allowed
 */
export function checkLockfile(lock) {
  /** @type {{name: string, version: string, license: string}[]} */
  const problems = [];
  for (const [path, entry] of Object.entries(lock.packages ?? {})) {
    if (path === '' || entry.link) continue;
    const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
    const license = typeof entry.license === 'string' ? entry.license : '';
    if (!license || !isAllowed(license))
      problems.push({ name, version: entry.version ?? '?', license: license || '(none)' });
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2] ?? 'package-lock.json';
  const problems = checkLockfile(JSON.parse(readFileSync(file, 'utf8')));
  if (problems.length > 0) {
    for (const p of problems) console.error(`Not allowed: ${p.name}@${p.version} (${p.license})`);
    process.exit(1);
  }
  console.log(`Licence check passed for ${file}.`);
}
