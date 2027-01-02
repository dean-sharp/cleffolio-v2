import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import path from 'node:path';
import { id } from '@cleffolio/contracts';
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
  withFirstMigrations,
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

// If these fail, run `pnpm --filter @cleffolio/db generate --name <what-changed>`.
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

  test('have the same names for both databases', () => {
    const names = (dialect: Dialect) =>
      readJournal(migrationsFolder(dialect)).entries.map(({ tag }) => tag);
    expect(names('sqlite')).toEqual(names('postgres'));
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

    test('adding the account columns keeps the users and sessions there are', async () => {
      await (await testDatabase.open(withFirstMigrations(name, 1))).close();
      const created = '2026-12-30T10:00:00.000Z';
      const expiresAt = '2999-01-01T00:00:00.000Z';
      for (const sql of [
        `INSERT INTO users (id, username, email, password_hash, role, status, must_change_password, created_at)
         VALUES ('1', 'anna', 'anna@example.com', 'hash', 'admin', 'active', true, '${created}'),
                ('2', 'zoë', NULL, NULL, 'user', 'pending', false, '${created}')`,
        `INSERT INTO identities VALUES ('i', '2', 'https://id.example', 'zoe', '${created}')`,
        `INSERT INTO sessions VALUES ('a', '1', '${created}', '${expiresAt}'),
                                     ('z', '2', '${created}', '${expiresAt}')`,
      ]) {
        await testDatabase.query(sql);
      }

      const db = await testDatabase.open();
      try {
        const added = {
          passwordChangedAt: null,
          temporaryPasswordExpiresAt: null,
          theme: 'device',
        };
        expect(await db.users.find('1')).toEqual({
          id: '1',
          username: 'anna',
          displayName: 'anna',
          email: 'anna@example.com',
          passwordHash: 'hash',
          role: 'admin',
          status: 'active',
          mustChangePassword: true,
          createdAt: created,
          ...added,
        });
        expect(await db.users.find('2')).toEqual({
          id: '2',
          username: 'zoë',
          displayName: 'zoë',
          email: null,
          passwordHash: null,
          role: 'user',
          status: 'pending',
          mustChangePassword: false,
          createdAt: created,
          ...added,
        });
        for (const [tokenHash, userId] of [
          ['a', '1'],
          ['z', '2'],
        ] as const) {
          expect(await db.sessions.find(tokenHash)).toEqual({
            tokenHash,
            userId,
            staysSignedIn: false,
            createdAt: created,
            expiresAt,
          });
        }
        expect(await db.identities.find('https://id.example', 'zoe')).toMatchObject({
          userId: '2',
        });

        // The table was made again in SQLite. Its rules have to be there too.
        const copy = { username: 'ANNA', role: 'user', status: 'active' } as const;
        expect(await db.users.create(copy)).toEqual({ ok: false, error: 'username_taken' });
        expect(
          await db.users.create({ ...copy, username: 'ben', email: 'Anna@example.com' }),
        ).toEqual({ ok: false, error: 'email_taken' });
        await db.users.delete('2');
        expect(await db.sessions.find('z')).toBeUndefined();
        expect(await db.identities.find('https://id.example', 'zoe')).toBeUndefined();
      } finally {
        await db.close();
      }
    });

    test('a new database and an upgraded one have the same lists, which are added once', async () => {
      const upgraded = await create();
      try {
        await (await upgraded.open(withFirstMigrations(name, 2))).close();
        for (const database of [testDatabase, upgraded]) {
          const first = await database.open();
          const [instruments, levels] = [
            await first.instruments.list(),
            await first.difficultyLevels.list(),
          ];
          await first.close();
          expect(instruments.map((instrument) => instrument.name)).toEqual([
            'Bass guitar',
            'Bassoon',
            'Cello',
            'Clarinet',
            'Cor anglais',
            'Double bass',
            'Drum kit',
            'Euphonium',
            'Flute',
            'French horn',
            'Guitar',
            'Harp',
            'Keyboard',
            'Oboe',
            'Organ',
            'Percussion',
            'Piano',
            'Piccolo',
            'Recorder',
            'Saxophone',
            'Timpani',
            'Trombone',
            'Trumpet',
            'Tuba',
            'Ukulele',
            'Viola',
            'Violin',
            'Voice',
          ]);
          expect(levels.map((level) => level.name)).toEqual([
            'Initial',
            ...[1, 2, 3, 4, 5, 6, 7, 8].map((grade) => `Grade ${String(grade)}`),
          ]);
          for (const item of [...instruments, ...levels]) {
            expect(id.parse(item.id)).toBe(item.id);
            expect(item.retiredAt).toBeNull();
          }

          // One that an admin deleted must not come back.
          await database.query("DELETE FROM instruments WHERE name = 'Tuba'");
          const second = await database.open();
          expect(await second.instruments.list()).toEqual(
            instruments.filter((instrument) => instrument.name !== 'Tuba'),
          );
          expect(await second.difficultyLevels.list()).toEqual(levels);
          await second.close();
        }
      } finally {
        await upgraded.remove();
      }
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
    await db.sessions.create({
      tokenHash: 'a',
      userId: result.user.id,
      staysSignedIn: true,
      expiresAt,
    });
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
    expect(backups()).toEqual(['before-migration-0003.sqlite']);
    const backup = new BetterSqlite3(
      path.join(testDatabase.backupFolder, 'before-migration-0003.sqlite'),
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
