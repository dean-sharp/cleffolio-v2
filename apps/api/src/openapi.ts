import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openDatabase } from '@cleffolio/db';
import { buildServer } from './server.ts';

/** The committed copy that `packages/api-client` is generated from. */
export const openApiFile = path.join(
  import.meta.dirname,
  '../../../packages/api-client/openapi.json',
);

/** The OpenAPI document of the routes as they are now. */
export async function createOpenApi(): Promise<string> {
  const dataFolder = await mkdtemp(path.join(tmpdir(), 'cleffolio-openapi-'));
  try {
    const database = await openDatabase({
      type: 'sqlite',
      file: path.join(dataFolder, 'cleffolio.sqlite'),
      backupFolder: dataFolder,
    });
    try {
      const server = await buildServer({ database, dataFolder, logStream: { write: () => true } });
      await server.ready();
      const document = `${JSON.stringify(server.swagger(), null, 2)}\n`;
      await server.close();
      return document;
    } finally {
      await database.close();
    }
  } finally {
    await rm(dataFolder, { recursive: true });
  }
}
