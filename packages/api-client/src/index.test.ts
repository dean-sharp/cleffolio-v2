import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, expectTypeOf, onTestFinished, test, vi } from 'vitest';
import { generateClient, generatedFolder } from '../scripts/generator.ts';
import { getMeta } from './index.ts';

function readFiles(folder: string): Record<string, string> {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
  return Object.fromEntries(
    files.map((file) => [path.relative(folder, file), readFileSync(file, 'utf8')]),
  );
}

test('the client is up to date. If not, run `pnpm generate`', { timeout: 30_000 }, async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'cleffolio-client-'));
  onTestFinished(() => {
    rmSync(folder, { recursive: true });
  });
  await generateClient(folder);

  expect(readFiles(generatedFolder)).toEqual(readFiles(folder));
});

test('a function is named after its route’s operationId, and has its types', async () => {
  const fetched = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(
      Response.json({ version: '1.2.3', apiVersions: ['v1'], minimumMobileVersion: null }),
    );
  onTestFinished(() => {
    fetched.mockRestore();
  });

  const response = await getMeta();

  expect(fetched).toHaveBeenCalledWith('/api/meta', { method: 'GET' });
  if (response.status !== 200) throw new Error('Not the answer that was sent');
  expect(response.data.version).toBe('1.2.3');
  expectTypeOf(response.data.apiVersions).toEqualTypeOf<string[]>();
});
