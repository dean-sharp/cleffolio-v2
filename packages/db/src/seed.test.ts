import { writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, onTestFinished, test } from 'vitest';
import { DatabaseStartupError } from './errors.ts';
import type { NewUser } from './repositories.ts';
import { seedUsers } from './seed.ts';
import { createSqlite, testDatabases, type TestDatabase } from './testing/databases.ts';

let hashes = 0;
const hashPassword = () => Promise.resolve(`hash ${String((hashes += 1))}`);

const everyone = ['sample-admin', 'sample-anna', 'sample-ben'];

describe.each(testDatabases)('$name', ({ name, skip, create }) => {
  describe.skipIf(skip)('sample users', () => {
    let testDatabase: TestDatabase;

    beforeEach(async () => {
      testDatabase = await create();
    });
    afterEach(async () => {
      await testDatabase.remove();
    });

    const readUsers = () => testDatabase.query('SELECT * FROM users ORDER BY username');

    async function addUser(user: Pick<NewUser, 'username' | 'email'>): Promise<void> {
      const db = await testDatabase.open();
      await db.users.create({ ...user, role: 'admin', status: 'active' });
      await db.close();
    }

    test('an admin and two users are added to a new database', async () => {
      expect(await seedUsers(testDatabase.config, hashPassword)).toEqual({
        ok: true,
        added: everyone,
      });
      expect(await readUsers()).toMatchObject([
        { username: 'sample-admin', role: 'admin', status: 'active' },
        { username: 'sample-anna', role: 'user', status: 'active' },
        { username: 'sample-ben', role: 'user', status: 'active' },
      ]);
    });

    test('each has a password hash of their own', async () => {
      await seedUsers(testDatabase.config, hashPassword);
      const users = (await readUsers()) as { password_hash: string }[];
      expect(new Set(users.map((user) => user.password_hash)).size).toBe(3);
      expect(users[0]?.password_hash).toMatch(/^hash /);
    });

    test('running it again adds the ones that are missing, and gives everyone the new password', async () => {
      await seedUsers(testDatabase.config, hashPassword);
      const db = await testDatabase.open();
      const admin = await db.users.findByUsername('sample-admin');
      await db.sessions.create({
        tokenHash: 'a',
        userId: admin?.id ?? '',
        staysSignedIn: true,
        expiresAt: '2999-01-01T00:00:00.000Z',
      });
      await db.close();
      await testDatabase.query("DELETE FROM users WHERE username = 'sample-anna'");

      expect(await seedUsers(testDatabase.config, () => Promise.resolve('new'))).toEqual({
        ok: true,
        added: ['sample-anna'],
      });
      expect(await readUsers()).toMatchObject([
        { id: admin?.id, password_hash: 'new' },
        { username: 'sample-anna', password_hash: 'new' },
        { username: 'sample-ben', password_hash: 'new' },
      ]);
      expect(await testDatabase.query('SELECT * FROM sessions')).toEqual([]);
    });

    test.each([
      ['anyone else', { username: 'anna', email: 'anna@example.com' }],
      ['someone with a sample username', { username: 'sample-anna', email: 'a@b.example' }],
      ['someone with a sample username and no email', { username: 'sample-anna' }],
    ])('a database with %s is left as it was', async (_who, person) => {
      await addUser(person);
      const before = await readUsers();
      expect(await seedUsers(testDatabase.config, hashPassword)).toEqual({
        ok: false,
        error: 'has_real_users',
      });
      expect(await readUsers()).toEqual(before);
    });

    test('a real user beside the sample ones is enough to refuse', async () => {
      await seedUsers(testDatabase.config, hashPassword);
      await testDatabase.query("DELETE FROM users WHERE username = 'sample-ben'");
      await addUser({ username: 'zoe' });
      expect(await seedUsers(testDatabase.config, hashPassword)).toEqual({
        ok: false,
        error: 'has_real_users',
      });
      expect(await readUsers()).toHaveLength(3);
    });

    test('a database with a real user isn’t updated either', async () => {
      await addUser({ username: 'zoe' });
      // As it would be if the app's newest migration hadn't been applied yet.
      const migrations =
        name === 'sqlite' ? '__drizzle_migrations' : 'drizzle.__drizzle_migrations';
      await testDatabase.query(`DELETE FROM ${migrations}`);

      expect(await seedUsers(testDatabase.config, hashPassword)).toEqual({
        ok: false,
        error: 'has_real_users',
      });
      expect(await testDatabase.query(`SELECT * FROM ${migrations}`)).toEqual([]);
    });
  });
});

test('a file that isn’t a database is explained', async () => {
  const testDatabase = createSqlite();
  onTestFinished(() => testDatabase.remove());
  await (await testDatabase.open()).close();
  writeFileSync(testDatabase.file, 'not a database'.repeat(100));
  await expect(seedUsers(testDatabase.config, hashPassword)).rejects.toThrow(DatabaseStartupError);
});
