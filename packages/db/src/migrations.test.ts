import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import {
  generateDrizzleJson,
  generateMigration,
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from 'drizzle-kit/api';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DatabaseStartupError, openDatabase } from './index.ts';
import { openPostgres } from './postgres.ts';
import * as postgresSchema from './schema/postgres.ts';
import * as sqliteSchema from './schema/sqlite.ts';
import { createSqlite, testDatabases, type TestDatabase } from './testing/databases.ts';
import {
  migrationsFolder,
  readJournal,
  withNextMigration,
  type Dialect,
} from './testing/migrations.ts';

function latestSnapshot(dialect: Dialect): unknown {
  const folder = path.join(migrationsFolder(dialect), 'meta');
  const file = readdirSync(folder)
    .filter((name) => name.endsWith('_snapshot.json'))
    .sort()
    .at(-1);
  return JSON.parse(readFileSync(path.join(folder, file ?? ''), 'utf8'));
}

// If these fail, run `pnpm --filter @cleffolio/db generate`.
describe('the committed migrations', () => {
  test('make the SQLite schema', async () => {
    const current: unknown = await generateSQLiteDrizzleJson({ ...sqliteSchema });
    const committed = latestSnapshot('sqlite');
    expect(await generateSQLiteMigration(committed, current)).toEqual([]);
  });

  test('make the PostgreSQL schema', async () => {
    const current: unknown = generateDrizzleJson({ ...postgresSchema });
    const committed = latestSnapshot('postgres');
    expect(await generateMigration(committed, current)).toEqual([]);
  });

  // One that is older than the last one applied would be left out without an error.
  test.each(['sqlite', 'postgres'] as const)('are in date order for %s', (dialect) => {
    const dates = readJournal(migrationsFolder(dialect)).entries.map(({ when }) => when);
    expect(dates).toEqual([...new Set(dates)].sort((a, b) => a - b));
  });
});

describe.each(testDatabases)('$name', ({ name, skip, create }) => {
  describe.skipIf(skip)('opening', () => {
    let testDatabase: TestDatabase;
    beforeEach(async () => {
      testDatabase = await create();
    });
    afterEach(() => testDatabase.remove());

    test('applies new migrations and keeps the data', async () => {
      const first = await testDatabase.open();
      await first.settings.set('a', '1');
      await first.close();

      const next = withNextMigration(name, 'CREATE TABLE extra (id text)');
      for (let start = 0; start < 2; start++) {
        const db = await testDatabase.open(next);
        expect(await db.settings.get('a')).toBe('1');
        await db.close();
      }
      expect(await testDatabase.query('SELECT * FROM extra')).toEqual([]);
    });

    test('a migration that fails throws a clear error and changes nothing', async () => {
      await (await testDatabase.open()).close();
      const broken = withNextMigration(
        name,
        'CREATE TABLE extra (id text);--> statement-breakpoint\nINSERT INTO missing VALUES (1)',
      );

      const opening = testDatabase.open(broken);
      await expect(opening).rejects.toBeInstanceOf(DatabaseStartupError);
      await expect(opening).rejects.toThrow(/missing.*It has not been changed/);
      await expect(testDatabase.query('SELECT * FROM extra')).rejects.toThrow('extra');
      await (await testDatabase.open()).close();
    });
  });
});

describe('sqlite', () => {
  let testDatabase: ReturnType<typeof createSqlite>;
  beforeEach(() => {
    testDatabase = createSqlite();
  });
  afterEach(() => testDatabase.remove());

  const backups = () => readdirSync(testDatabase.backupFolder);

  async function createWithSession(): Promise<void> {
    const db = await testDatabase.open();
    const result = await db.users.create({ username: 'anna', role: 'admin', status: 'active' });
    if (!result.ok) throw new Error(result.error);
    const expiresAt = '2999-01-01T00:00:00.000Z';
    await db.sessions.create({ tokenHash: 'a', userId: result.user.id, expiresAt });
    await db.close();
  }

  test('uses WAL mode', async () => {
    await (await testDatabase.open()).close();
    expect(await testDatabase.query('PRAGMA journal_mode')).toEqual([{ journal_mode: 'wal' }]);
  });

  test('is backed up before a migration, and only then', async () => {
    await createWithSession();
    await (await testDatabase.open()).close();
    expect(backups).toThrow('ENOENT');

    const next = withNextMigration('sqlite', 'DELETE FROM users');
    await expect(testDatabase.open(next)).rejects.toThrow('refer to deleted ones');
    const good = withNextMigration('sqlite', "UPDATE users SET username = 'changed'");
    await (await testDatabase.open(good)).close();
    await (await testDatabase.open(good)).close();

    // One, although two migrations were tried.
    expect(backups()).toEqual(['before-migration-0001.sqlite']);
    const backup = new BetterSqlite3(
      path.join(testDatabase.backupFolder, 'before-migration-0001.sqlite'),
    );
    expect(backup.prepare('SELECT username FROM users').all()).toEqual([{ username: 'anna' }]);
    expect(backup.pragma('integrity_check', { simple: true })).toBe('ok');
    backup.close();
    expect(await testDatabase.query('SELECT username FROM users')).toEqual([
      { username: 'changed' },
    ]);
  });

  // Windows has no such permissions.
  test.skipIf(process.platform === 'win32')(
    'only the account that runs the app can read the database and its backup',
    async () => {
      const db = await testDatabase.open();
      await db.settings.set('a', '1');
      const permissions = (file: string) => statSync(file).mode & 0o777;
      expect(permissions(testDatabase.file)).toBe(0o600);
      expect(permissions(`${testDatabase.file}-wal`)).toBe(0o600);
      await db.close();

      await (await testDatabase.open(withNextMigration('sqlite', 'SELECT 1'))).close();
      const [backup = ''] = backups();
      expect(permissions(path.join(testDatabase.backupFolder, backup))).toBe(0o600);
    },
  );

  test('is not migrated if the backup fails', async () => {
    await createWithSession();
    // A file where the folder should be.
    writeFileSync(testDatabase.backupFolder, '');
    const next = withNextMigration('sqlite', 'DROP TABLE sessions');

    await expect(testDatabase.open(next)).rejects.toThrow(DatabaseStartupError);
    expect(await testDatabase.query('SELECT token_hash FROM sessions')).toHaveLength(1);
    rmSync(testDatabase.backupFolder);
  });

  test('a migration that recreates a table keeps the rows that refer to it', async () => {
    await createWithSession();
    // The steps drizzle-kit writes to change a column.
    const recreate = withNextMigration(
      'sqlite',
      [
        'PRAGMA foreign_keys=OFF;',
        'CREATE TABLE __new_users AS SELECT * FROM users;',
        'DROP TABLE users;',
        'ALTER TABLE __new_users RENAME TO users;',
        'CREATE UNIQUE INDEX users_id ON users (id);',
        'PRAGMA foreign_keys=ON;',
      ].join('--> statement-breakpoint\n'),
    );
    const db = await testDatabase.open(recreate);
    expect(await db.sessions.find('a')).toBeDefined();
    await db.close();
  });

  test('a file that is not a database is reported', async () => {
    mkdirSync(path.dirname(testDatabase.file));
    writeFileSync(testDatabase.file, 'not a database, but long enough to look like one'.repeat(9));
    await expect(testDatabase.open()).rejects.toThrow(/cleffolio\.sqlite.*not a database/);
  });

  test('a folder that cannot be made is reported', async () => {
    writeFileSync(path.dirname(testDatabase.file), '');
    await expect(testDatabase.open()).rejects.toThrow(/^Can't open .*cleffolio\.sqlite/);
  });
});

test('a PostgreSQL server that is not there is reported without the password', async () => {
  const opening = openDatabase({
    type: 'postgres',
    connectionString: 'postgres://cleffolio:hunter2@127.0.0.1:1/cleffolio',
  });
  await expect(opening).rejects.toThrow(DatabaseStartupError);
  await expect(opening).rejects.toThrow('ECONNREFUSED');
  await expect(opening).rejects.not.toThrow('hunter2');
});

test('a PostgreSQL server that never answers is reported', async () => {
  const sockets: Socket[] = [];
  const silent = createServer((socket) => sockets.push(socket));
  await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
  const { port } = silent.address() as AddressInfo;
  try {
    const connectionString = `postgres://cleffolio@127.0.0.1:${String(port)}/cleffolio`;
    const opening = openPostgres({ type: 'postgres', connectionString }, undefined, 100);
    await expect(opening).rejects.toThrow(DatabaseStartupError);
    await expect(opening).rejects.toThrow('timeout');
    expect(sockets).toHaveLength(1);
  } finally {
    for (const socket of sockets) socket.destroy();
    silent.close();
  }
});
