// Bundle budget (NFR-PERF-005, TC-242): the JavaScript that loads at start, gzip, must stay within
// 250 kB. "At start" is the entry module script of index.html, the worker it spawns
// (`new Worker(new URL(...))`) and every module either reaches through static `import`/`export …
// from`. Chunks loaded with `import()` (MathJax, the statistics charts, the views) are on demand
// and not counted. Usage: node scripts/check-bundle.mjs [dist]
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

/** 250 kB as in NFR-PERF-005 (decimal kilobytes, the stricter reading). */
export const BUDGET_BYTES = 250_000;

/** Static imports and re-exports: `import x from"./a.js"`, `import"./a.js"`, `export*from"./a.js"`. */
const STATIC = /\b(?:import|export)\s*(?:[^'"`();]*?\bfrom\s*)?["'`](\.{1,2}\/[^"'`]+?\.js)["'`]/g;
/** Worker scripts: `new Worker(new URL("/base/assets/x.js", import.meta.url))` (Vite output). */
const WORKER = /new\s+(?:Shared)?Worker\(\s*new\s+URL\(\s*["'`]([^"'`]+?\.js)["'`]/g;

/**
 * @param {string} dist
 * @returns {string} the entry script's path inside dist
 */
function entryScript(dist) {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const match = /<script[^>]*type="module"[^>]*src="([^"]+)"/.exec(html);
  if (!match?.[1]) throw new Error('index.html has no entry script (<script type="module" src>)');
  return join(dist, 'assets', basename(match[1]));
}

/**
 * Collects the start-up JavaScript of a built site.
 * @param {string} dist
 * @returns {{files: {name: string, bytes: number, gzip: number}[], total: number}}
 */
export function initialJs(dist) {
  const seen = new Set();
  const queue = [entryScript(dist)];
  /** @type {{name: string, bytes: number, gzip: number}[]} */
  const files = [];
  while (queue.length > 0) {
    const file = /** @type {string} */ (queue.shift());
    if (seen.has(file)) continue;
    seen.add(file);
    if (!existsSync(file)) throw new Error(`${file} is imported at start but missing`);
    const source = readFileSync(file);
    files.push({ name: basename(file), bytes: source.length, gzip: gzipSync(source, { level: 9 }).length });
    const text = source.toString('utf8');
    for (const [, spec] of text.matchAll(STATIC)) queue.push(resolve(dirname(file), /** @type {string} */ (spec)));
    for (const [, url] of text.matchAll(WORKER))
      queue.push(join(dist, 'assets', basename(/** @type {string} */ (url))));
  }
  return { files, total: files.reduce((sum, f) => sum + f.gzip, 0) };
}

/**
 * @param {string} dist
 * @returns {{ok: boolean, total: number, files: {name: string, bytes: number, gzip: number}[]}}
 */
export function checkBundle(dist) {
  const result = initialJs(dist);
  return { ...result, ok: result.total <= BUDGET_BYTES };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dist = process.argv[2] ?? 'dist';
  const result = checkBundle(dist);
  for (const f of result.files) console.log(`${f.name}: ${String(f.gzip)} B gzip (${String(f.bytes)} B)`);
  /** @param {number} n */
  const kb = (n) => `${(n / 1000).toFixed(1)} kB`;
  if (!result.ok) {
    console.error(
      `Initial JavaScript ${kb(result.total)} gzip exceeds the budget of ${kb(BUDGET_BYTES)} (NFR-PERF-005).`,
    );
    process.exit(1);
  }
  console.log(`Bundle check passed: initial JavaScript ${kb(result.total)} gzip of ${kb(BUDGET_BYTES)}.`);
}
