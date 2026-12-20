import { defineConfig, devices } from '@playwright/test';

// Local runs may point Chromium at a pre-installed browser (e.g. a sandbox without
// Playwright downloads). CI installs all three engines with `npx playwright install`.
const chromiumPath = process.env.PW_CHROMIUM_PATH;
const port = String(Number(process.env.E2E_PORT ?? 4173));
const releasePort = String(Number(port) + 1);
// `npm run perf` (RECALL_PERF=1) runs only the perf projects for tests/perf/ against the dev
// server, which serves the bench pages; the default run never includes them (plan §3.1).
const perf = process.env.RECALL_PERF === '1';
const chromium = {
  ...devices['Desktop Chrome'],
  ...(chromiumPath ? { launchOptions: { executablePath: chromiumPath } } : {}),
};

export default defineConfig({
  testDir: perf ? 'tests/perf' : 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${port}/learning/`,
    trace: 'off',
  },
  projects: perf
    ? [
        { name: 'perf-chromium', use: chromium },
        { name: 'perf-webkit', use: { ...devices['Desktop Safari'] } },
      ]
    : [
        { name: 'chromium', use: chromium },
        { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
        { name: 'webkit', use: { ...devices['Desktop Safari'] } },
      ],
  // The release bench (tests/perf/release/, IU-050) needs the service worker and the test hook of
  // the `--mode e2e` build, so the perf run also previews that build on the next port.
  webServer: [
    {
      command: perf
        ? `npm run dev -- --port ${port} --strictPort`
        : `npm run build -- --mode e2e && npm run preview -- --port ${port} --strictPort`,
      url: `http://localhost:${port}/learning/`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    ...(perf
      ? [
          {
            command: `npm run build -- --mode e2e && npm run preview -- --port ${releasePort} --strictPort`,
            url: `http://localhost:${releasePort}/learning/`,
            reuseExistingServer: !process.env.CI,
            timeout: 180_000,
          },
        ]
      : []),
  ],
});
