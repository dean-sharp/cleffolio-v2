import path from 'node:path';
import { openDatabase, type DatabaseConfig } from '@cleffolio/db';
import type { FastifyInstance } from 'fastify';
import { startServer } from './server.ts';

/** `data` in the repository, unless `DATA_DIR` says otherwise. */
const defaultDataFolder = path.join(import.meta.dirname, '../../../data');

export function databaseConfig(env: NodeJS.ProcessEnv): DatabaseConfig {
  if (env.DATABASE_URL) return { type: 'postgres', connectionString: env.DATABASE_URL };
  const dataFolder = path.resolve(env.DATA_DIR ?? defaultDataFolder);
  return {
    type: 'sqlite',
    file: path.join(dataFolder, 'db/cleffolio.sqlite'),
    backupFolder: path.join(dataFolder, 'backups'),
  };
}

/** Opens the database, which updates it if needed, and only then accepts requests. */
export async function startApp(
  env: NodeJS.ProcessEnv,
  host: string,
  port: number,
): Promise<FastifyInstance> {
  const database = await openDatabase(databaseConfig(env));
  try {
    const server = await startServer(host, port);
    server.server.on('close', () => void database.close());
    return server;
  } catch (error) {
    await database.close();
    throw error;
  }
}
