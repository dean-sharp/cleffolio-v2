import { readdirSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Read from disk so that a new package can't be added without a threshold.
const packages = readdirSync(new URL('packages', import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => `packages/${entry.name}`);

// Every script extension that lint covers, so a test can't be skipped because of its name.
const testFiles = '*.{test,spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}';

export default defineConfig({
  // The default leaves out .cts. Coverage can't parse the types left in, so it drops the file.
  oxc: { include: /\.([cm]?ts|[jt]sx)$/ },
  test: {
    // Not e2e/, which belongs to Playwright.
    include: [`{apps,packages}/*/src/**/${testFiles}`, `tools/**/${testFiles}`],
    globalSetup: 'packages/db/src/testing/setup.ts',
    // A stray `.only` would otherwise hide failing tests.
    allowOnly: false,
    coverage: {
      // Listing sources counts files that no test imports.
      include: ['{apps/api,packages/*}/src/**/*.{ts,tsx,mts,cts}'],
      exclude: [`**/${testFiles}`, 'packages/api-client/src/generated/**'],
      reporter: ['text', 'html'],
      // Per workspace, so a well-tested one can't hide a poorly tested one.
      thresholds: Object.fromEntries(
        ['apps/api', ...packages].map((workspace) => [`${workspace}/src/**`, { lines: 80 }]),
      ),
    },
  },
});
