import { DatabaseStartupError, openDatabase, type Database } from '@cleffolio/db';
import type { FastifyInstance } from 'fastify';
import { ConfigError, readConfig, type Config } from './config.ts';
import { prepareDataFolder } from './data-folder.ts';
import { buildServer } from './server.ts';

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code ?? 'unknown error';

async function openDataFolder({ dataFolder }: Config): Promise<void> {
  try {
    await prepareDataFolder(dataFolder);
  } catch (error) {
    throw new ConfigError(
      `DATA_DIR must be a folder the app can write to, but ${dataFolder} isn't (${codeOf(error)}).`,
    );
  }
}

async function listen(server: FastifyInstance, { host, port }: Config): Promise<void> {
  try {
    await server.listen({ host, port });
  } catch (error) {
    switch (codeOf(error)) {
      case 'EADDRINUSE':
        throw new ConfigError(
          `PORT ${String(port)} is already in use on ${host}. Stop the other program, or choose another port.`,
        );
      case 'EACCES':
        throw new ConfigError(`PORT ${String(port)} needs permission that the app doesn't have.`);
      case 'ENOTFOUND':
      case 'EAI_AGAIN':
      case 'EADDRNOTAVAIL':
        throw new ConfigError(`HOST must be an address of this computer, but it is "${host}".`);
    }
    throw error;
  }
}

async function connect({ database }: Config): Promise<Database> {
  try {
    return await openDatabase(database);
  } catch (error) {
    if (database.type === 'sqlite' || !(error instanceof DatabaseStartupError)) throw error;
    throw new DatabaseStartupError(`${error.message} Check DATABASE_URL.`);
  }
}

/** Opens the database, which updates it if needed, and only then accepts requests. */
export async function startApp(env: NodeJS.ProcessEnv): Promise<FastifyInstance> {
  const config = readConfig(env);
  await openDataFolder(config);
  const database = await connect(config);
  try {
    const server = await buildServer({ ...config, database });
    await listen(server, config);
    server.server.on('close', () => void database.close());
    return server;
  } catch (error) {
    await database.close();
    throw error;
  }
}

/**
 * Starts the app and returns the exit code to stop with once nothing is left running. A wrong setting
 * or a database that can't be used is explained in one line, because it is usually for the person
 * running the app to fix.
 */
export async function runApp(env: NodeJS.ProcessEnv): Promise<number> {
  try {
    await startApp(env);
    return 0;
  } catch (error) {
    if (!(error instanceof DatabaseStartupError || error instanceof ConfigError)) throw error;
    console.error(error.message);
    return 1;
  }
}
