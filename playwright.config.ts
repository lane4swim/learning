import { defineConfig, devices } from '@playwright/test';

// Local runs may point Chromium at a pre-installed browser (e.g. a sandbox without
// Playwright downloads). CI installs all three engines with `npx playwright install`.
const chromiumPath = process.env.PW_CHROMIUM_PATH;
const port = String(Number(process.env.E2E_PORT ?? 4173));

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${port}/learning/`,
    trace: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(chromiumPath ? { launchOptions: { executablePath: chromiumPath } } : {}),
      },
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: `npm run build -- --mode e2e && npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}/learning/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
