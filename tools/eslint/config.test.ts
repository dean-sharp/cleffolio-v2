import path from 'node:path';
import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '../..');

test('the import rules apply to .jsx files', async () => {
  const eslint = new ESLint({ cwd: repoRoot });
  const code = `import '@cleffolio/db';\nexport const X = () => <p />;\n`;
  const filePath = path.join(repoRoot, 'apps/web/src/x.jsx');
  const [result] = await eslint.lintText(code, { filePath });

  expect(result?.messages.map((message) => message.ruleId)).toEqual([
    'cleffolio/import-boundaries',
  ]);
});
