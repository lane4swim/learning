import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

// Base path: GitHub Pages serves the app under /learning/ (D-21). Override with BASE_PATH.
const base = process.env.BASE_PATH ?? '/learning/';

function buildCommit(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

// FR-127: the build commit is embedded so the About screen and the deploy smoke can find it.
function buildCommitMeta(): Plugin {
  const commit = buildCommit();
  return {
    name: 'recall:build-commit',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'build-commit', content: commit }, injectTo: 'head' }],
  };
}

// ADR-008 / FR-127: ship the licence text with the served files.
function emitLicense(): Plugin {
  return {
    name: 'recall:license',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'LICENSE', source: readFileSync('LICENSE', 'utf8') });
    },
  };
}

export default defineConfig({
  base,
  plugins: [preact({ prerender: { enabled: false } }), buildCommitMeta(), emitLicense()],
  build: { target: 'es2022', sourcemap: true },
});
