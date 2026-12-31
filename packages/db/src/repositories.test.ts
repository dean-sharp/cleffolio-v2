import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { Database, NewUser, User } from './repositories.ts';
import { testDatabases, type TestDatabase } from './testing/databases.ts';

const missingId = '00000000-0000-4000-8000-000000000000';
const later = '2999-01-01T00:00:00.000Z';

const newUser = (values: Partial<NewUser> = {}): NewUser => ({
  username: 'anna',
  role: 'user',
  status: 'active',
  ...values,
});

describe.each(testDatabases)('$name', ({ skip, create }) => {
  describe.skipIf(skip)('repositories', () => {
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

    async function createUser(values?: Partial<NewUser>): Promise<User> {
      const result = await db.users.create(newUser(values));
      if (!result.ok) throw new Error(result.error);
      return result.user;
    }

    test('a user is stored and found by ID and by username', async () => {
      const user = await createUser({ email: 'anna@example.com', passwordHash: 'hash' });

      expect(user).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
        username: 'anna',
        email: 'anna@example.com',
        passwordHash: 'hash',
        role: 'user',
        status: 'active',
        mustChangePassword: false,
        createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) as string,
      });
      expect(await db.users.find(user.id)).toEqual(user);
      expect(await db.users.findByUsername('anna')).toEqual(user);
      expect(await db.users.findByUsername('ben')).toBeUndefined();
      expect(await db.users.find(missingId)).toBeUndefined();
    });

    test('users are listed by username', async () => {
      expect(await db.users.list()).toEqual([]);
      const ben = await createUser({ username: 'ben' });
      const anna = await createUser();
      expect(await db.users.list()).toEqual([anna, ben]);
    });

    test.each([
      ['anna', 'ANNA'],
      ['Zoë', 'zOË'],
    ])('the username %s is the same as %s', async (first, second) => {
      const user = await createUser({ username: first });
      const ben = await createUser({ username: 'ben' });
      const taken = { ok: false, error: 'username_taken' };

      expect(user.username).toBe(first.toLowerCase());
      expect(await db.users.findByUsername(second)).toEqual(user);
      expect(await db.users.create(newUser({ username: second }))).toEqual(taken);
      expect(await db.users.update(ben.id, { username: second })).toEqual(taken);
      expect(await db.users.update(user.id, { username: second })).toEqual({ ok: true, user });
    });

    test('a username can only be used once', async () => {
      await createUser();
      expect(await db.users.create(newUser())).toEqual({ ok: false, error: 'username_taken' });
    });

    test.each([
      ['anna@example.com', 'ANNA@Example.com'],
      ['zoë@example.com', 'ZOË@example.com'],
    ])('the email %s is the same as %s', async (first, second) => {
      await createUser({ email: first });
      const ben = await createUser({ username: 'ben' });
      const taken = { ok: false, error: 'email_taken' };

      expect(await db.users.create(newUser({ username: 'cat', email: second }))).toEqual(taken);
      expect(await db.users.update(ben.id, { email: second })).toEqual(taken);
      expect((await db.users.find(ben.id))?.email).toBeNull();
    });

    test('of two users who take an email at the same moment, one is refused', async () => {
      const results = await Promise.all(
        ['anna', 'ben'].map((username) =>
          db.users.create(
            newUser({ username, email: `${username === 'ben' ? 'A' : 'a'}@b.example` }),
          ),
        ),
      );
      expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    });

    test('the database itself refuses a username or email that differs only in case', async () => {
      const insert = (id: string, username: string, email: string) =>
        testDatabase.query(
          `INSERT INTO users (id, username, email, role, status, created_at)
           VALUES ('${id}', '${username}', '${email}', 'user', 'active', '')`,
        );
      await insert('a', 'Anna', 'Anna@example.com');
      await expect(insert('b', 'ben', 'anna@EXAMPLE.com')).rejects.toThrow('users_email_unique');
      await expect(insert('b', 'aNNA', 'b@b.example')).rejects.toThrow('users_username_unique');
    });

    test('any number of users can have no email', async () => {
      const users = [
        await createUser({ username: 'a' }),
        await createUser({ username: 'b', email: null }),
        await createUser({ username: 'c', email: '' }),
        await createUser({ username: 'd', email: '' }),
      ];
      expect(users.map((user) => user.email)).toEqual([null, null, null, null]);
    });

    test('when the username and email are both taken, the username is reported', async () => {
      await createUser({ email: 'anna@example.com' });
      expect(await db.users.create(newUser({ email: 'anna@example.com' }))).toEqual({
        ok: false,
        error: 'username_taken',
      });

      const ben = await createUser({ username: 'ben' });
      const update = (username: string) =>
        db.users.update(ben.id, { username, email: 'anna@example.com' });
      expect(await update('Anna')).toEqual({ ok: false, error: 'username_taken' });
      expect(await update('Ben')).toEqual({ ok: false, error: 'email_taken' });
    });

    test('an update changes only what it is given', async () => {
      const user = await createUser({ email: 'anna@example.com' });
      const updated = { ...user, status: 'disabled', mustChangePassword: true };

      expect(
        await db.users.update(user.id, { status: 'disabled', mustChangePassword: true }),
      ).toEqual({ ok: true, user: updated });
      expect(await db.users.find(user.id)).toEqual(updated);
      expect(await db.users.update(missingId, { role: 'admin' })).toEqual({
        ok: false,
        error: 'not_found',
      });
    });

    test('an update that changes nothing returns the user as it is', async () => {
      const user = await createUser({ email: 'anna@example.com' });

      expect(await db.users.update(user.id, {})).toEqual({ ok: true, user });
      expect(await db.users.update(user.id, { email: undefined })).toEqual({ ok: true, user });
      expect(await db.users.update(missingId, {})).toEqual({ ok: false, error: 'not_found' });
    });

    test('an identity is unique for its issuer', async () => {
      const anna = await createUser();
      const ben = await createUser({ username: 'ben' });
      const values = { userId: anna.id, issuer: 'https://id.example', subject: '1' };
      const created = await db.identities.create(values);

      expect(created).toMatchObject({ ok: true, identity: values });
      expect(await db.identities.find('https://id.example', '1')).toMatchObject(values);
      expect(await db.identities.find('https://other.example', '1')).toBeUndefined();
      expect(await db.identities.create({ ...values, userId: ben.id })).toEqual({
        ok: false,
        error: 'identity_taken',
      });
      expect(
        await db.identities.create({ ...values, issuer: 'https://other.example' }),
      ).toMatchObject({ ok: true });
    });

    test('a session is found until it expires or is deleted', async () => {
      const { id: userId } = await createUser();
      const session = await db.sessions.create({ tokenHash: 'a', userId, expiresAt: later });
      await db.sessions.create({
        tokenHash: 'expired',
        userId,
        expiresAt: new Date(Date.now() - 1).toISOString(),
      });

      expect(await db.sessions.find('a')).toEqual(session);
      expect(await db.sessions.find('expired')).toBeUndefined();
      await db.sessions.delete('a');
      expect(await db.sessions.find('a')).toBeUndefined();
    });

    test("deleting a user deletes their identities and sessions, and nobody else's", async () => {
      const anna = await createUser();
      const ben = await createUser({ username: 'ben' });
      for (const { id: userId, username } of [anna, ben]) {
        await db.identities.create({ userId, issuer: 'https://id.example', subject: username });
        await db.sessions.create({ tokenHash: username, userId, expiresAt: later });
      }
      await db.users.delete(anna.id);

      expect(await db.users.find(anna.id)).toBeUndefined();
      expect(await testDatabase.query('SELECT user_id FROM identities')).toEqual([
        { user_id: ben.id },
      ]);
      expect(await testDatabase.query('SELECT user_id FROM sessions')).toEqual([
        { user_id: ben.id },
      ]);
    });

    test('a setting can be set and replaced', async () => {
      expect(await db.settings.get('maxUploadBytes')).toBeUndefined();
      await db.settings.set('maxUploadBytes', '1');
      await db.settings.set('maxUploadBytes', '2');
      expect(await db.settings.get('maxUploadBytes')).toBe('2');
    });

    test('an unexpected error does not contain the values in the query', async () => {
      const error: unknown = await db.sessions
        .create({ tokenHash: 'secret-hash', userId: missingId, expiresAt: later })
        .catch((reason: unknown) => reason);

      expect(error).toBeInstanceOf(Error);
      expect(error).toMatchObject({
        name: 'DatabaseError',
        message: expect.stringMatching(/foreign key/i) as string,
      });
      expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toMatch(
        new RegExp(`secret-hash|${missingId}`),
      );
      expect((error as Error).cause).toBeUndefined();
    });
  });
});
