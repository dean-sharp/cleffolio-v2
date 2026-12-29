import path from 'node:path';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, it } from 'vitest';
import { importBoundaries } from './import-boundaries.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const repoRoot = path.resolve(import.meta.dirname, '../..');
const inRepo = (file: string) => path.join(repoRoot, file);

const workspaces = {
  'packages/contracts': [],
  'packages/db': ['contracts'],
  'packages/api-client': ['contracts'],
  'packages/score-viewer': ['contracts'],
  'apps/api': ['contracts', 'db'],
  'apps/web': ['contracts', 'api-client', 'score-viewer'],
};
const names = Object.keys(workspaces).map((workspace) => path.basename(workspace));

// Every workspace against every other, so the whole CLAUDE.md table is covered.
const pairs = Object.entries(workspaces).flatMap(([workspace, allowed]: [string, string[]]) =>
  names
    .filter((name) => name !== path.basename(workspace))
    .map((name) => ({
      allowed: allowed.includes(name),
      filename: inRepo(`${workspace}/src/a.ts`),
      code: `import { x } from '@cleffolio/${name}'; // from ${workspace}`,
    })),
);

const web = inRepo('apps/web/src/a.ts');

new RuleTester({ languageOptions: { parser: tseslint.parser } }).run(
  'import-boundaries',
  importBoundaries,
  {
    valid: [
      ...pairs.filter((pair) => pair.allowed).map(({ filename, code }) => ({ filename, code })),
      { filename: web, code: `import { x } from './b.ts';` },
      { filename: web, code: `import { x } from '..';` },
      { filename: web, code: `import { x } from 'react';` },
      { filename: inRepo('packages/db/src/a.ts'), code: `import { x } from 'drizzle-orm';` },
      { filename: inRepo('packages/score-viewer/src/a.ts'), code: `import x from 'verovio';` },
      { filename: inRepo('apps/api/src/a.ts'), code: `import x from '@coderline/alphatab';` },
      { filename: inRepo('e2e/a.ts'), code: `import { x } from '../tools/b.ts';` },
    ],
    invalid: [
      ...pairs
        .filter((pair) => !pair.allowed)
        .map(({ filename, code }) => ({
          filename,
          code,
          errors: [{ messageId: 'internal' }],
        })),
      ...[
        `import type { X } from '@cleffolio/db';`,
        `import { x } from '@cleffolio/db/schema';`,
        `export { x } from '@cleffolio/db';`,
        `export * from '@cleffolio/db';`,
        `const x = import('@cleffolio/db');`,
        'const x = import(`@cleffolio/db`);',
        `type X = import('@cleffolio/db').X;`,
      ].map((code) => ({ filename: web, code, errors: [{ messageId: 'internal' }] })),
      {
        filename: web,
        code: `import { x } from '../../../packages/db/src/index.ts';`,
        errors: [{ messageId: 'relative' }],
      },
      {
        filename: web,
        code: `import { x } from '../../../packages/contracts/src/index.ts';`,
        errors: [{ messageId: 'relative' }],
      },
      {
        filename: inRepo('apps/api/src/a.ts'),
        code: `import { eq } from 'drizzle-orm/sqlite-core';`,
        errors: [{ messageId: 'library' }],
      },
      { filename: web, code: `import x from 'verovio/wasm';`, errors: [{ messageId: 'library' }] },
      {
        filename: web,
        code: `import x from '@coderline/alphatab';`,
        errors: [{ messageId: 'library' }],
      },
      {
        filename: inRepo('packages/new-one/src/a.ts'),
        code: `export const x = 1;`,
        errors: [{ messageId: 'unlisted' }],
      },
    ],
  },
);
