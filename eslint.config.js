import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import { importBoundaries } from './tools/eslint/import-boundaries.ts';

export default defineConfig(
  globalIgnores(['**/dist/', 'coverage/', 'playwright-report/', 'test-results/']),
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { cleffolio: { rules: { 'import-boundaries': importBoundaries } } },
    rules: { 'cleffolio/import-boundaries': 'error' },
  },
  {
    // Naming the extension is what makes ESLint look at these files. No tsconfig includes them, so
    // the rules that need type information are off.
    files: ['**/*.jsx'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    files: ['apps/web/**'],
    extends: [reactHooks.configs.flat.recommended],
  },
);
