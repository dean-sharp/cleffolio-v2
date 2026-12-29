import path from 'node:path';
import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '../..');

// Loading the whole ESLint config is slow on a busy machine, so allow more than the default 5 s.
test('the import rules apply to .jsx files', { timeout: 30_000 }, async () => {
  const eslint = new ESLint({ cwd: repoRoot });
  const code = `import '@cleffolio/db';\nexport const X = () => <p />;\n`;
  const filePath = path.join(repoRoot, 'apps/web/src/x.jsx');
  const [result] = await eslint.lintText(code, { filePath });

  expect(result?.messages.map((message) => message.ruleId)).toEqual([
    'cleffolio/import-boundaries',
  ]);
});
