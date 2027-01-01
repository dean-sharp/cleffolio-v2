import path from 'node:path';
import { sql } from 'drizzle-orm';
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
  connectionTimeoutMillis = 10_000,
): Promise<Database> {
  // Without a timeout, a server that accepts the connection but never answers would leave the app
  // waiting with no message.
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis });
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
  const repositories = createRepositories(db, schema, (statements) =>
    db.transaction(async (transaction) => {
      // Two statements at the same moment wouldn't see each other's changes. This lets others read,
      // but not write. A new session refers to its user, so it waits as well, and one that starts
      // while its user's sessions are being ended can't be missed.
      await transaction.execute(sql`lock table ${schema.users} in exclusive mode`);
      const results: unknown[] = [];
      for (const statement of statements(transaction)) results.push(await statement);
      return results as never;
    }),
  );
  return { ...repositories, close: () => pool.end() };
}
