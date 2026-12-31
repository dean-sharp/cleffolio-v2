import { writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, onTestFinished, test } from 'vitest';
import { DatabaseStartupError } from './errors.ts';
import type { NewUser } from './repositories.ts';
import { seedUsers } from './seed.ts';
import { createSqlite, testDatabases, type TestDatabase } from './testing/databases.ts';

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
      expect(await seedUsers(testDatabase.config)).toEqual({ ok: true, added: everyone });
      expect(await readUsers()).toMatchObject([
        { username: 'sample-admin', role: 'admin', status: 'active' },
        { username: 'sample-anna', role: 'user', status: 'active' },
        { username: 'sample-ben', role: 'user', status: 'active' },
      ]);
    });

    test('running it again only adds the ones that are missing', async () => {
      await seedUsers(testDatabase.config);
      const before = await readUsers();
      expect(await seedUsers(testDatabase.config)).toEqual({ ok: true, added: [] });
      expect(await readUsers()).toEqual(before);

      await testDatabase.query("DELETE FROM users WHERE username = 'sample-anna'");
      expect(await seedUsers(testDatabase.config)).toEqual({ ok: true, added: ['sample-anna'] });
    });

    test.each([
      ['anyone else', { username: 'anna', email: 'anna@example.com' }],
      ['someone with a sample username', { username: 'sample-anna', email: 'a@b.example' }],
      ['someone with a sample username and no email', { username: 'sample-anna' }],
    ])('a database with %s is left as it was', async (_who, person) => {
      await addUser(person);
      const before = await readUsers();
      expect(await seedUsers(testDatabase.config)).toEqual({ ok: false, error: 'has_real_users' });
      expect(await readUsers()).toEqual(before);
    });

    test('a real user beside the sample ones is enough to refuse', async () => {
      await seedUsers(testDatabase.config);
      await testDatabase.query("DELETE FROM users WHERE username = 'sample-ben'");
      await addUser({ username: 'zoe' });
      expect(await seedUsers(testDatabase.config)).toEqual({ ok: false, error: 'has_real_users' });
      expect(await readUsers()).toHaveLength(3);
    });

    test('a database with a real user isn’t updated either', async () => {
      await addUser({ username: 'zoe' });
      // As it would be if the app's newest migration hadn't been applied yet.
      const migrations =
        name === 'sqlite' ? '__drizzle_migrations' : 'drizzle.__drizzle_migrations';
      await testDatabase.query(`DELETE FROM ${migrations}`);

      expect(await seedUsers(testDatabase.config)).toEqual({ ok: false, error: 'has_real_users' });
      expect(await testDatabase.query(`SELECT * FROM ${migrations}`)).toEqual([]);
    });
  });
});

test('a file that isn’t a database is explained', async () => {
  const testDatabase = createSqlite();
  onTestFinished(() => testDatabase.remove());
  await (await testDatabase.open()).close();
  writeFileSync(testDatabase.file, 'not a database'.repeat(100));
  await expect(seedUsers(testDatabase.config)).rejects.toThrow(DatabaseStartupError);
});
