import { readdirSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Read from disk so that a new package can't be added without a threshold.
const packages = readdirSync(new URL('packages', import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => `packages/${entry.name}`);

export default defineConfig({
  test: {
    include: ['{apps,packages}/*/src/**/*.test.{ts,tsx}', 'tools/**/*.test.ts'],
    // A stray `.only` would otherwise hide failing tests.
    allowOnly: false,
    coverage: {
      // Listing sources counts files that no test imports.
      include: ['{apps/api,packages/*}/src/**/*.{ts,tsx,mts,cts}'],
      exclude: ['**/*.test.{ts,tsx}', 'packages/api-client/src/generated/**'],
      reporter: ['text', 'html'],
      // Per workspace, so a well-tested one can't hide a poorly tested one.
      thresholds: Object.fromEntries(
        ['apps/api', ...packages].map((workspace) => [`${workspace}/src/**`, { lines: 80 }]),
      ),
    },
  },
});
