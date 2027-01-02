import path from 'node:path';
import { generate } from 'orval';

export const generatedFolder = path.join(import.meta.dirname, '../src/generated');

/** Writes the client for `openapi.json`, which `pnpm generate` makes from the API's routes. */
export async function generateClient(
  folder: string,
  openApiFile = path.join(import.meta.dirname, '../openapi.json'),
): Promise<void> {
  await generate({
    input: openApiFile,
    output: { target: path.join(folder, 'index.ts'), client: 'fetch', mode: 'single', clean: true },
  });
}
