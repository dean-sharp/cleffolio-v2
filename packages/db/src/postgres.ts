import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { DatabaseStartupError, toSafeError } from './errors.ts';
import { createRepositories, type Database } from './repositories.ts';
import * as schema from './schema/postgres.ts';

export interface PostgresConfig {
  type: 'postgres';
  connectionString: string;
}

export async function openPostgres(
  { connectionString }: PostgresConfig,
  migrationsFolder = path.join(import.meta.dirname, '../migrations/postgres'),
): Promise<Database> {
  const pool = new pg.Pool({ connectionString });
  // Without a listener, losing an idle connection would stop the app. The pool replaces it.
  pool.on('error', (error) => {
    console.error(`Lost a PostgreSQL connection: ${toSafeError(error).message}`);
  });

  const db = drizzle(pool);
  try {
    await migrate(db, { migrationsFolder });
  } catch (error) {
    await pool.end();
    throw new DatabaseStartupError(
      `Can't connect to or update the PostgreSQL database: ${toSafeError(error).message}. It has not been changed.`,
    );
  }
  return { ...createRepositories(db, schema), close: () => pool.end() };
}
