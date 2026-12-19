// Third-party licence list for the About screen (FR-127, SCR-018): every package that ships in the
// app (the non-dev packages of package-lock.json) with its version, SPDX licence and licence text
// from node_modules. No network. Writes src/ui/views/about/thirdParty.json; the About test fails
// when the list no longer matches the lockfile. Run: node scripts/gen-third-party.mjs
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const OUTPUT = 'src/ui/views/about/thirdParty.json';
const VENDORED = 'scripts/licence-texts';

/**
 * @param {string} dir package directory
 * @returns {string} the licence text, or '' if the package ships none
 */
export function licenseText(dir) {
  const file = readdirSync(dir).find((name) => /^(licen[cs]e|copying)(\.(md|txt|markdown))?$/i.test(name));
  if (file) return readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n').trim();
  // A package that ships no licence file: the text from scripts/licence-texts/<name>.txt, taken
  // from the same project (e.g. mj-context-menu 0.6.1, a MathJax dependency, Apache-2.0).
  const vendored = join(
    VENDORED,
    `${dir.slice(dir.lastIndexOf('node_modules/') + 'node_modules/'.length).replace('/', '__')}.txt`,
  );
  return existsSync(vendored) ? readFileSync(vendored, 'utf8').replace(/\r\n/g, '\n').trim() : '';
}

/**
 * @param {any} lock parsed package-lock.json (lockfile v3)
 * @param {(dir: string) => string} readText
 * @returns {{name: string, version: string, license: string, text: string}[]}
 */
export function thirdPartyList(lock, readText = licenseText) {
  return Object.entries(lock.packages ?? {})
    .filter(([path, entry]) => path !== '' && !entry.dev && !entry.link)
    .map(([path, entry]) => ({
      name: path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length),
      version: entry.version ?? '',
      license: entry.license ?? '',
      text: readText(path),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const list = thirdPartyList(JSON.parse(readFileSync('package-lock.json', 'utf8')));
  const missing = list.filter((p) => p.text === '');
  if (missing.length > 0) {
    for (const p of missing) console.error(`No licence text: ${p.name}@${p.version}`);
    process.exit(1);
  }
  writeFileSync(OUTPUT, `${JSON.stringify(list, null, 2)}\n`);
  console.log(`${OUTPUT}: ${String(list.length)} packages`);
}
