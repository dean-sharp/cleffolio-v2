import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import { importBoundaries } from './tools/eslint/import-boundaries.ts';

export default defineConfig(
  globalIgnores([
    '**/dist/',
    'apps/api/public/',
    'coverage/',
    'packages/api-client/src/generated/',
    'playwright-report/',
    'test-results/',
  ]),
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
    files: ['apps/api/src/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression[callee.object.property.name="log"][callee.property.name=/^(trace|debug|info|warn|error|fatal)$/] > .arguments:not(Literal, ObjectExpression)',
          message:
            'Log fixed text, with values in an object before it. The logger can only keep titles, email addresses and other private text out of the object.',
        },
      ],
    },
  },
  {
    files: ['apps/web/**'],
    extends: [reactHooks.configs.flat.recommended],
  },
);
