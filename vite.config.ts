import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import preact from '@preact/preset-vite';
import { build, defineConfig, type Plugin } from 'vite';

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

// The app name is a placeholder (OQ-002) kept in one place: public/manifest.webmanifest.
interface WebManifest {
  name: string;
  short_name: string;
  theme_color: string;
}
const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as WebManifest;

function appMeta(): Plugin {
  return {
    name: 'recall:app-meta',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => ({
        html: html.replace('%APP_NAME%', manifest.name),
        tags: [
          { tag: 'meta', attrs: { name: 'theme-color', content: manifest.theme_color }, injectTo: 'head' },
          {
            tag: 'meta',
            attrs: { name: 'apple-mobile-web-app-title', content: manifest.short_name },
            injectTo: 'head',
          },
        ],
      }),
    },
  };
}

// §12.3, delivered as a meta tag because GitHub Pages cannot set headers (§13.2). Build only:
// the dev server injects an inline preamble for hot reload, which this policy would block.
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "font-src 'self' blob: data:",
  "connect-src 'self'",
  "frame-src 'none'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "manifest-src 'self'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'recall:csp',
    apply: 'build',
    // Literal text right after <meta charset>, so it precedes every script and link.
    transformIndexHtml: (html) =>
      html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      ),
  };
}

function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? filesIn(full) : [full];
  });
}

// bench/: the owner's release bench page (D-73), published beside the app but never cached by it.
const NOT_PRECACHED = /(^|\/)(sw\.js|404\.html|LICENSE)$|\.map$|^bench\//;

// Release bench page (D-73, TC-080…TC-082): tests/perf/release/bench.html is built on its own into
// <outDir>/bench/ so the owner can open it on an iPhone from GitHub Pages. A separate build, so the
// app's chunks and its start-up JavaScript stay as they are; the app does not link to it, and the
// service worker does not precache it (NOT_PRECACHED). Listed before serviceWorker(): Vite runs the
// closeBundle hooks in plugin order.
const BENCH_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function releaseBench(): Plugin {
  let outDir = 'dist';
  return {
    name: 'recall:release-bench',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async closeBundle() {
      await build({
        configFile: false,
        logLevel: 'warn',
        root: 'tests/perf/release',
        base: `${base}bench/`,
        publicDir: false,
        plugins: [
          {
            name: 'recall:bench-csp',
            transformIndexHtml: (html) =>
              html.replace(
                '<meta charset="utf-8" />',
                `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${BENCH_CSP}" />`,
              ),
          },
        ],
        build: {
          outDir: resolve(outDir, 'bench'),
          emptyOutDir: true,
          target: 'es2022',
          rolldownOptions: { input: 'tests/perf/release/bench.html' },
        },
      });
    },
  };
}

// FR-112: after the app is written, build src/sw/sw.ts into <outDir>/sw.js (scope = base) with
// the precache list of every emitted file and its content hash. Any change to the app changes
// sw.js, which is how browsers detect an update (WF-06).
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'recall:service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async closeBundle() {
      const precache = filesIn(outDir)
        .map((file) => relative(outDir, file).split(sep).join('/'))
        .filter((url) => !NOT_PRECACHED.test(url))
        .sort()
        .map((url) => ({
          url,
          revision: createHash('sha256')
            .update(readFileSync(join(outDir, url)))
            .digest('hex')
            .slice(0, 16),
        }));
      const buildId = createHash('sha256').update(JSON.stringify(precache)).digest('hex').slice(0, 12);
      await build({
        configFile: false,
        logLevel: 'warn',
        publicDir: false,
        define: { __RECALL_BUILD_ID__: JSON.stringify(buildId) },
        build: {
          outDir,
          emptyOutDir: false,
          copyPublicDir: false,
          sourcemap: true,
          target: 'es2022',
          lib: { entry: 'src/sw/sw.ts', formats: ['iife'], name: 'recallServiceWorker', fileName: () => 'sw.js' },
        },
      });
      // Prepend the precache list as plain JSON (one extra line; the source map shifts by one line).
      const swFile = join(outDir, 'sw.js');
      const mapFile = `${swFile}.map`;
      writeFileSync(swFile, `self.__RECALL_PRECACHE__=${JSON.stringify(precache)};\n${readFileSync(swFile, 'utf8')}`);
      const map = JSON.parse(readFileSync(mapFile, 'utf8')) as { mappings: string };
      writeFileSync(mapFile, JSON.stringify({ ...map, mappings: `;${map.mappings}` }));
    },
  };
}

export default defineConfig({
  base,
  plugins: [
    preact({ prerender: { enabled: false } }),
    appMeta(),
    contentSecurityPolicy(),
    buildCommitMeta(),
    emitLicense(),
    releaseBench(),
    serviceWorker(),
  ],
  build: { target: 'es2022', sourcemap: true },
});
