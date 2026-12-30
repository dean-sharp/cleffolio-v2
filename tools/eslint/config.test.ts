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

test('the API may only log fixed text', { timeout: 30_000 }, async () => {
  const eslint = new ESLint({ cwd: repoRoot });
  const lint = async (call: string) => {
    const code = `import type { FastifyRequest } from 'fastify';
export function log(request: FastifyRequest, title: string, error: Error): void {
  ${call};
}
export const used = [log];
`;
    // An existing file, because the rules that use types need one.
    const filePath = path.join(repoRoot, 'apps/api/src/errors.ts');
    const [result] = await eslint.lintText(code, { filePath });
    return result?.messages
      .map((message) => message.ruleId)
      .filter((rule) => rule === 'no-restricted-syntax' || rule === 'no-console');
  };

  expect(await lint("request.log.info({ title }, 'Added')")).toEqual([]);
  for (const call of [
    'request.log.info(title)',
    'request.log.error(error)',
    'request.log.info(`Added ${title}`)',
    "request.log.info('Added ' + title)",
    "request.log.info('Added %s', title)",
    'request.log.error({ err: error }, error.message)',
    'const { log } = request; log.info(title)',
    'const logger = request.log; logger.info(title)',
    'request.log.child({}).info(title)',
  ]) {
    expect(await lint(call), call).toEqual(['no-restricted-syntax']);
  }
  expect(await lint('console.log(title)')).toEqual(['no-console']);
});
