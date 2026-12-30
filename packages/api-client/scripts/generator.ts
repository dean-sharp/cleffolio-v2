import path from 'node:path';
import { generate } from 'orval';

export const generatedFolder = path.join(import.meta.dirname, '../src/generated');

/** Writes the client for `openapi.json`, which `pnpm generate` makes from the API's routes. */
export async function generateClient(folder: string): Promise<void> {
  await generate({
    input: path.join(import.meta.dirname, '../openapi.json'),
    output: { target: path.join(folder, 'index.ts'), client: 'fetch', mode: 'single', clean: true },
  });
}
