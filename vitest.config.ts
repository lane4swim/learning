import preact from '@preact/preset-vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [preact({ prerender: { enabled: false } })],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: [
            'src/domain/**/*.test.ts',
            'src/worker/**/*.test.ts',
            'src/shared/**/*.test.ts',
            'scripts/**/*.test.ts',
            'tests/unit/**/*.test.ts',
            'tests/scenarios/**/*.test.ts',
            'tests/integration/**/*.test.ts',
            'tests/ci/**/*.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          include: ['src/ui/**/*.test.{ts,tsx}'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/**/*.test.*'],
      // NFR-MAINT-001: ≥ 90 % line coverage for the domain core (checked by `npm run test:coverage`).
      thresholds: {
        'src/domain/scheduler/**': { lines: 90 },
        'src/domain/template/**': { lines: 90 },
        'src/domain/search/**': { lines: 90 },
        'src/domain/backup/**': { lines: 90 },
        'src/domain/csv/**': { lines: 90 },
      },
    },
  },
});
