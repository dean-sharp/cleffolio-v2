import path from 'node:path';
import { ConfigError, readConfig } from '../../apps/api/src/config.ts';
import { DatabaseStartupError, openDatabase } from '../../packages/db/src/index.ts';
import { seedUsers } from '../../packages/db/src/seed.ts';

/** Adds the sample data to the database that the API would use. Returns a message, and whether it worked. */
export async function seed(env: NodeJS.ProcessEnv): Promise<{ ok: boolean; message: string }> {
  try {
    const database = await openDatabase(readConfig(env).database);
    try {
      const result = await seedUsers(database);
      if (!result.ok) {
        return {
          ok: false,
          message:
            'This database has users that aren’t sample ones, so no sample data was added. To use another database, set DATA_DIR or DATABASE_URL.',
        };
      }
      const message = result.added.length
        ? `Added ${result.added.join(', ')}. They have no passwords.`
        : 'The sample users are already there.';
      return { ok: true, message };
    } finally {
      await database.close();
    }
  } catch (error) {
    if (!(error instanceof DatabaseStartupError || error instanceof ConfigError)) throw error;
    return { ok: false, message: error.message };
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const { ok, message } = await seed(process.env);
  if (ok) {
    console.log(message);
  } else {
    console.error(message);
    process.exitCode = 1;
  }
}
