import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { Database } from './repositories.ts';
import { seedUsers } from './seed.ts';
import { testDatabases, type TestDatabase } from './testing/databases.ts';

const everyone = ['sample-admin', 'sample-anna', 'sample-ben'];

describe.each(testDatabases)('$name', ({ skip, create }) => {
  describe.skipIf(skip)('sample users', () => {
    let testDatabase: TestDatabase;
    let db: Database;

    beforeEach(async () => {
      testDatabase = await create();
      db = await testDatabase.open();
    });
    afterEach(async () => {
      await db.close();
      await testDatabase.remove();
    });

    test('an admin and two users are added to an empty database', async () => {
      expect(await seedUsers(db)).toEqual({ ok: true, added: everyone });
      const users = await db.users.list();
      expect(users.map(({ username, role, status }) => [username, role, status])).toEqual([
        ['sample-admin', 'admin', 'active'],
        ['sample-anna', 'user', 'active'],
        ['sample-ben', 'user', 'active'],
      ]);
    });

    test('running it again only adds the ones that are missing', async () => {
      await seedUsers(db);
      const before = await db.users.list();
      expect(await seedUsers(db)).toEqual({ ok: true, added: [] });
      expect(await db.users.list()).toEqual(before);

      await db.users.delete(before[1]?.id ?? '');
      expect(await seedUsers(db)).toEqual({ ok: true, added: ['sample-anna'] });
    });

    test.each([
      ['anyone else', { username: 'anna', email: 'anna@example.com' }],
      ['someone with a sample username', { username: 'sample-anna', email: 'a@b.example' }],
      ['someone with a sample username and no email', { username: 'sample-anna' }],
    ])('a database with %s is left as it was', async (_who, person) => {
      await db.users.create({ ...person, role: 'admin', status: 'active' });
      const before = await db.users.list();
      expect(await seedUsers(db)).toEqual({ ok: false, error: 'has_real_users' });
      expect(await db.users.list()).toEqual(before);
    });

    test('a real user beside the sample ones is enough to refuse', async () => {
      await seedUsers(db);
      await db.users.delete((await db.users.findByUsername('sample-ben'))?.id ?? '');
      await db.users.create({ username: 'zoe', role: 'user', status: 'pending' });
      expect(await seedUsers(db)).toEqual({ ok: false, error: 'has_real_users' });
      expect(await db.users.findByUsername('sample-ben')).toBeUndefined();
    });
  });
});
