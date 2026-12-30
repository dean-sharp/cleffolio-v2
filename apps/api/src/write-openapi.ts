import { writeFile } from 'node:fs/promises';
import { createOpenApi, openApiFile } from './openapi.ts';

await writeFile(openApiFile, await createOpenApi());
