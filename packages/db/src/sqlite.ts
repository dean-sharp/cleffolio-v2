import { closeSync, mkdirSync, openSync } from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { DatabaseStartupError, toSafeError } from './errors.ts';
import type { Queries, Tables } from './queries.ts';
import { createRepositories, type Database } from './repositories.ts';
import * as schema from './schema/sqlite.ts';

export interface SqliteConfig {
  type: 'sqlite';
  file: string;
  /** Where the database is copied to before it is migrated. */
  backupFolder: string;
}

/**
 * Makes the file, if it isn't there, so that only the app's own account can read it: it holds
 * password hashes. SQLite gives the files it keeps beside a database the same permissions.
 */
function createPrivateFile(file: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  closeSync(openSync(file, 'a', 0o600));
}

export async function openSqlite(
  { file, backupFolder }: SqliteConfig,
  migrationsFolder = path.join(import.meta.dirname, '../migrations/sqlite'),
): Promise<Database> {
  let client: BetterSqlite3.Database;
  try {
    createPrivateFile(file);
    client = new BetterSqlite3(file);
  } catch (error) {
    throw new DatabaseStartupError(`Can't open ${file}: ${toSafeError(error).message}`);
  }
  try {
    await migrate(client, file, backupFolder, migrationsFolder);
    client.pragma('journal_mode = WAL');
    client.pragma('foreign_keys = ON');
  } catch (error) {
    client.close();
    throw error;
  }

  // The repositories are written once, against the PostgreSQL types. The two schemas are checked to
  // be the same, and the tests run on both databases, which is what makes this cast safe.
  const db = drizzle(client) as unknown as Queries;
  const repositories = createRepositories(
    db,
    schema as unknown as Tables,
    // Drizzle's own transaction can't wait for the repositories, so this runs the statements without
    // waiting. `immediate` keeps out other programs, such as a script run beside the app.
    (statements) =>
      new Promise((resolve) => {
        const runAll = client.transaction(() =>
          statements(db).map((statement) => (statement as unknown as { all(): unknown }).all()),
        );
        resolve(runAll.immediate() as never);
      }),
  );
  return {
    ...repositories,
    close: () => {
      client.close();
      return Promise.resolve();
    },
  };
}

/**
 * Does what Drizzle's own `migrate` does, with the same table, except that broken references undo it.
 */
async function migrate(
  client: BetterSqlite3.Database,
  file: string,
  backupFolder: string,
  migrationsFolder: string,
): Promise<void> {
  let backup: string | undefined;
  try {
    const isNew = client.prepare('SELECT 1 FROM sqlite_master').get() === undefined;
    client.exec(
      'CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY, hash text NOT NULL, created_at numeric)',
    );
    const last = client
      .prepare<[], number | null>('SELECT max(created_at) FROM __drizzle_migrations')
      .pluck()
      .get();
    const migrations = readMigrationFiles({ migrationsFolder });
    const pending = migrations.filter(({ folderMillis }) => folderMillis > (last ?? 0));
    if (pending.length === 0) return;

    if (!isNew) {
      // Named after the migration, not the time. A container that keeps restarting after a failure
      // then replaces one backup instead of filling the disk.
      const number = String(migrations.length - pending.length).padStart(4, '0');
      const target = path.join(backupFolder, `before-migration-${number}.sqlite`);
      createPrivateFile(target);
      await client.backup(target);
      backup = target;
    }

    // Changing a table in SQLite can mean dropping and recreating it. With foreign keys on, that
    // would delete every row that refers to it. This has no effect inside a transaction.
    client.pragma('foreign_keys = OFF');
    client.transaction(() => {
      const record = client.prepare(
        'INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)',
      );
      for (const { sql, hash, folderMillis } of pending) {
        for (const statement of sql) client.exec(statement);
        record.run(hash, folderMillis);
      }
      if ((client.pragma('foreign_key_check') as unknown[]).length > 0) {
        throw new Error('it leaves rows that refer to deleted ones');
      }
    })();
  } catch (error) {
    throw new DatabaseStartupError(
      `Can't update the database ${file}: ${toSafeError(error).message}. It has not been changed.` +
        (backup ? ` There is also a backup of it at ${backup}.` : ''),
    );
  }
}
