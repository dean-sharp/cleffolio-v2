import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import pg from 'pg';
import type { DatabaseConfig } from '../index.ts';
import type { Database } from '../repositories.ts';
import { openPostgres } from '../postgres.ts';
import { openSqlite } from '../sqlite.ts';

export interface TestDatabase {
  config: DatabaseConfig;
  /** Opens it, applying the migrations in a folder or, without one, the app's own. */
  open(migrationsFolder?: string): Promise<Database>;
  /** Runs SQL on a connection of its own, going round the repositories. */
  query(sql: string): Promise<unknown[]>;
  remove(): Promise<void>;
}

/** setup.ts says what happens without it. */
const adminUrl = process.env.TEST_DATABASE_URL;

export function createSqlite(): TestDatabase & { file: string; backupFolder: string } {
  const folder = mkdtempSync(path.join(tmpdir(), 'cleffolio-db-'));
  const file = path.join(folder, 'db/cleffolio.sqlite');
  const backupFolder = path.join(folder, 'backups');
  const config = { type: 'sqlite', file, backupFolder } as const;
  return {
    config,
    file,
    backupFolder,
    open: (migrationsFolder) => openSqlite(config, migrationsFolder),
    query: (sql) => {
      const client = new BetterSqlite3(file);
      try {
        const statement = client.prepare(sql);
        return Promise.resolve(statement.reader ? statement.all() : [statement.run()]);
      } catch (error) {
        return Promise.reject(error as Error);
      } finally {
        client.close();
      }
    },
    remove: () => {
      rmSync(folder, { recursive: true });
      return Promise.resolve();
    },
  };
}

async function queryPostgres(connectionString: string, sql: string): Promise<unknown[]> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return (await client.query<Record<string, unknown>>(sql)).rows;
  } finally {
    await client.end();
  }
}

/** Makes a new database on the server, so nothing already there is touched. */
async function createPostgres(): Promise<TestDatabase> {
  const server = adminUrl ?? '';
  const name = `cleffolio_test_${randomUUID().replaceAll('-', '')}`;
  await queryPostgres(server, `CREATE DATABASE ${name}`);
  const url = new URL(server);
  url.pathname = name;
  const config = { type: 'postgres', connectionString: url.href } as const;
  return {
    config,
    open: (migrationsFolder) => openPostgres(config, migrationsFolder),
    query: (sql) => queryPostgres(config.connectionString, sql),
    remove: async () => {
      await queryPostgres(server, `DROP DATABASE ${name} WITH (FORCE)`);
    },
  };
}

/** For `describe.each`, with `describe.skipIf(skip)` inside. */
export const testDatabases = [
  { name: 'sqlite', skip: false, create: () => Promise.resolve<TestDatabase>(createSqlite()) },
  { name: 'postgres', skip: !adminUrl, create: createPostgres },
] as const;
