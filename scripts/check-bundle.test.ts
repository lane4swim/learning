// TC-242 (AC-IU-050-4; NFR-PERF-005): the bundle check counts the JavaScript that loads at start
// (the entry script of index.html, the worker it spawns and their static imports, gzip) and fails
// above 250 kB; chunks loaded with import() (MathJax, charts, views) are on demand and not counted.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BUDGET_BYTES, checkBundle, initialJs } from './check-bundle.mjs';

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function site(files: Record<string, string>): string {
  dir = mkdtempSync(join(tmpdir(), 'recall-bundle-'));
  mkdirSync(join(dir, 'assets'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

const html = '<script type="module" crossorigin src="/learning/assets/index-a.js"></script>';

describe('TC-242 bundle check', () => {
  it('counts the entry, its static imports and the worker graph, not import() chunks', () => {
    const root = site({
      'index.html': html,
      'assets/index-a.js':
        'import{x as y}from"./shared-b.js";import"./side-c.js";const w=new Worker(new URL(`/learning/assets/main-d.js`,``+import.meta.url));import("./lazy-e.js");',
      'assets/shared-b.js': 'export*from"./deep-f.js";export const x=1;',
      'assets/side-c.js': 'console.log(1)',
      'assets/deep-f.js': 'export const z=2;',
      'assets/main-d.js': 'import{q}from"./worker-dep-g.js";',
      'assets/worker-dep-g.js': 'export const q=3;',
      'assets/lazy-e.js': 'export default "x".repeat(100000);',
    });
    const result = initialJs(root);
    expect(result.files.map((f) => f.name).sort()).toEqual([
      'deep-f.js',
      'index-a.js',
      'main-d.js',
      'shared-b.js',
      'side-c.js',
      'worker-dep-g.js',
    ]);
    expect(result.total).toBe(result.files.reduce((sum, f) => sum + f.gzip, 0));
    expect(checkBundle(root).ok).toBe(true);
  });

  it('fails above the budget of 250 kB gzip', () => {
    // Random bytes do not compress: 300 000 of them in base64 stay above 250 000 bytes gzip.
    const text = randomBytes(300_000).toString('base64');
    const root = site({ 'index.html': html, 'assets/index-a.js': `const s=${JSON.stringify(text)};` });
    const result = checkBundle(root);
    expect(BUDGET_BYTES).toBe(250_000);
    expect(result.total).toBeGreaterThan(BUDGET_BYTES);
    expect(result.ok).toBe(false);
  });

  it('fails when index.html names no module script', () => {
    const root = site({ 'index.html': '<p>no script</p>' });
    expect(() => initialJs(root)).toThrow(/entry script/);
  });
});
