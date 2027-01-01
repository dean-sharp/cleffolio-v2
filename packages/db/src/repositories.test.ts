import type { Account, CurrentUser } from '@cleffolio/contracts';
import { afterEach, beforeEach, describe, expect, expectTypeOf, test } from 'vitest';
import type {
  Database,
  NewIdentity,
  NewUser,
  User,
  UserChanges,
  UserListQuery,
} from './repositories.ts';
import { testDatabases, type TestDatabase } from './testing/databases.ts';

const missingId = '00000000-0000-4000-8000-000000000000';
const sooner = '2998-01-01T00:00:00.000Z';
const later = '2999-01-01T00:00:00.000Z';

const newUser = (values: Partial<NewUser> = {}): NewUser => ({
  username: 'anna',
  role: 'user',
  status: 'active',
  ...values,
});

test('the values a column allows are the ones in the contracts', () => {
  expectTypeOf<User['role']>().toEqualTypeOf<Account['role']>();
  expectTypeOf<User['status']>().toEqualTypeOf<Account['status']>();
  expectTypeOf<User['theme']>().toEqualTypeOf<CurrentUser['theme']>();
});

describe.each(testDatabases)('$name', ({ name, skip, create }) => {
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

    async function createUser(values?: Partial<NewUser>, identity?: NewIdentity): Promise<User> {
      const result = await db.users.create(newUser(values), identity);
      if (!result.ok) throw new Error(result.error);
      return result.user;
    }

    test('a user is stored and found by ID and by username', async () => {
      const user = await createUser({ email: 'anna@example.com', passwordHash: 'hash' });

      expect(user).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
        username: 'anna',
        displayName: 'anna',
        email: 'anna@example.com',
        passwordHash: 'hash',
        passwordChangedAt: user.createdAt,
        role: 'user',
        status: 'active',
        mustChangePassword: false,
        temporaryPasswordExpiresAt: null,
        theme: 'device',
        createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) as string,
      });
      expect(await db.users.find(user.id)).toEqual(user);
      expect(await db.users.findByUsername('anna')).toEqual(user);
      expect(await db.users.findByUsername('ben')).toBeUndefined();
      expect(await db.users.find(missingId)).toBeUndefined();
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
          `INSERT INTO users (id, username, display_name, email, role, status, created_at)
           VALUES ('${id}', '${username}', '', '${email}', 'user', 'active', '')`,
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
      const identity = { issuer: 'https://id.example', subject: '1' };
      const elsewhere = { ...identity, issuer: 'https://other.example' };
      const anna = await createUser({}, identity);

      expect(await db.identities.find(identity.issuer, '1')).toMatchObject({
        ...identity,
        userId: anna.id,
      });
      expect(await db.identities.find(elsewhere.issuer, '1')).toBeUndefined();
      const ben = newUser({ username: 'ben' });
      expect(await db.users.create(ben, identity)).toEqual({ ok: false, error: 'identity_taken' });
      expect(await db.users.create(ben, elsewhere)).toMatchObject({ ok: true });
    });

    test('a session is found until it expires or is deleted', async () => {
      const { id: userId } = await createUser();
      const session = await db.sessions.create({
        tokenHash: 'a',
        userId,
        staysSignedIn: true,
        expiresAt: later,
      });
      await db.sessions.create({
        tokenHash: 'expired',
        userId,
        staysSignedIn: true,
        expiresAt: new Date(Date.now() - 1).toISOString(),
      });

      expect(await db.sessions.find('a')).toEqual(session);
      expect(await db.sessions.find('expired')).toBeUndefined();
      await db.sessions.delete('a');
      expect(await db.sessions.find('a')).toBeUndefined();
    });

    test("deleting a user deletes their identities and sessions, and nobody else's", async () => {
      const issuer = 'https://id.example';
      const anna = await createUser({}, { issuer, subject: 'anna' });
      const ben = await createUser({ username: 'ben' }, { issuer, subject: 'ben' });
      for (const { id: userId, username } of [anna, ben]) {
        await db.sessions.create({
          tokenHash: username,
          userId,
          staysSignedIn: true,
          expiresAt: later,
        });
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

    test('a display name starts as the username, and need not be unique', async () => {
      const anna = await createUser({ username: 'Anna' });
      const ben = await createUser({ username: 'ben', displayName: 'Anna B' });
      expect([anna.displayName, ben.displayName]).toEqual(['anna', 'Anna B']);

      const changes = { displayName: 'Anna B', theme: 'dark' } as const;
      expect(await db.users.update(anna.id, changes)).toEqual({
        ok: true,
        user: { ...anna, ...changes },
      });
    });

    test('replacing a temporary password clears its expiry and records when', async () => {
      const temporary = { mustChangePassword: true, temporaryPasswordExpiresAt: later };
      const user = await createUser({ passwordHash: 'temporary', ...temporary });
      expect(user).toMatchObject({ ...temporary, passwordChangedAt: user.createdAt });
      // Changing something else leaves it alone.
      expect(await db.users.update(user.id, { displayName: 'Anna' })).toMatchObject({
        user: { ...temporary, passwordChangedAt: user.passwordChangedAt },
      });

      await testDatabase.query("UPDATE users SET password_changed_at = 'long ago'");
      const replaced = await db.users.setPassword(user.id, { passwordHash: 'own' });
      expect(replaced).toMatchObject({
        user: { mustChangePassword: false, temporaryPasswordExpiresAt: null },
      });
      // `undefined` means not given, as it does for every other field.
      await db.users.update(user.id, temporary);
      expect(
        await db.users.setPassword(user.id, {
          passwordHash: 'own',
          mustChangePassword: undefined,
          temporaryPasswordExpiresAt: undefined,
        }),
      ).toMatchObject({ user: { mustChangePassword: false, temporaryPasswordExpiresAt: null } });
      expect(replaced.ok && replaced.user.passwordChangedAt).toMatch(/^2\d{3}-.*Z$/);

      expect(
        await db.users.setPassword(user.id, { passwordHash: 'reset', ...temporary }),
      ).toMatchObject({ user: { passwordHash: 'reset', ...temporary } });
    });

    test('a password is replaced only while it is still the one that was checked', async () => {
      const temporary = { mustChangePassword: true, temporaryPasswordExpiresAt: later };
      const { id } = await createUser({ passwordHash: 'old', ...temporary });
      const ben = await createUser({ username: 'ben', passwordHash: 'old' });
      const other = await testDatabase.open();
      try {
        const results = await Promise.all([
          db.users.replacePassword(id, 'old', 'one'),
          other.users.replacePassword(id, 'old', 'two'),
        ]);
        const replaced = results.filter((user) => user !== undefined);
        expect(replaced).toHaveLength(1);
        expect(replaced[0]).toMatchObject({
          mustChangePassword: false,
          temporaryPasswordExpiresAt: null,
        });
        expect(await db.users.find(id)).toEqual(replaced[0]);
      } finally {
        await other.close();
      }

      await db.users.setPassword(id, { passwordHash: 'reset', ...temporary });
      expect(await db.users.replacePassword(id, 'old', 'three')).toBeUndefined();
      expect(await db.users.find(id)).toMatchObject({ passwordHash: 'reset', ...temporary });
      expect(await db.users.find(ben.id)).toEqual(ben);
    });

    test('a user without a password has no date for it', async () => {
      expect((await createUser()).passwordChangedAt).toBeNull();
    });

    test('the first user is an active admin, and there is only one first user', async () => {
      expect(await db.users.any()).toBe(false);
      const created = await db.users.createFirst({
        username: 'Anna',
        email: 'Anna@example.com',
        passwordHash: 'hash',
      });

      expect(created).toMatchObject({
        ok: true,
        user: {
          username: 'anna',
          displayName: 'anna',
          email: 'anna@example.com',
          passwordHash: 'hash',
          role: 'admin',
          status: 'active',
          mustChangePassword: false,
          temporaryPasswordExpiresAt: null,
          theme: 'device',
        },
      });
      const user = await db.users.findByUsername('anna');
      expect(created).toEqual({ ok: true, user });
      expect(user?.passwordChangedAt).toBe(user?.createdAt);
      expect(await db.users.any()).toBe(true);
      expect(await db.users.createFirst({ username: 'ben' })).toEqual({
        ok: false,
        error: 'has_users',
      });
    });

    test('of several first users at the same moment, one is created', async () => {
      const other = await testDatabase.open();
      try {
        const results = await Promise.all(
          ['a', 'b', 'c', 'd', 'e', 'f'].map((username, index) =>
            (index % 2 ? db : other).users.createFirst({ username }),
          ),
        );
        expect(results.filter(({ ok }) => ok)).toHaveLength(1);
        expect(await testDatabase.query('SELECT id FROM users')).toHaveLength(1);
      } finally {
        await other.close();
      }
    });

    describe('someone new from a provider', () => {
      const identity = { issuer: 'https://id.example', subject: '1' };
      const count = async (table: string) =>
        (await testDatabase.query(`SELECT id FROM ${table}`)).length;

      test('is created with their identity', async () => {
        const first = await db.users.createFirst({ username: 'anna' }, identity);
        const second = await db.users.create(newUser({ username: 'ben' }), {
          ...identity,
          subject: '2',
        });
        if (!first.ok || !second.ok) throw new Error('Not created');

        expect(await db.identities.listForUser(first.user.id)).toEqual([
          {
            ...identity,
            id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
            userId: first.user.id,
            createdAt: expect.stringMatching(/^\d{4}-.*Z$/) as string,
          },
        ]);
        expect(await db.identities.find(identity.issuer, '2')).toMatchObject({
          userId: second.user.id,
        });
      });

      test('is not created at all if the identity is taken', async () => {
        await db.users.create(newUser({ email: 'anna@example.com' }), identity);
        for (const email of [null, 'anna@example.com']) {
          expect(await db.users.create(newUser({ username: 'anna2', email }), identity)).toEqual({
            ok: false,
            error: 'identity_taken',
          });
        }
        expect([await count('users'), await count('identities')]).toEqual([1, 1]);
      });

      test('leaves no identity behind if the user is refused', async () => {
        await createUser({ email: 'anna@example.com' });
        expect(
          await db.users.create(newUser({ username: 'ben', email: 'anna@example.com' }), identity),
        ).toEqual({ ok: false, error: 'email_taken' });
        expect(await db.users.createFirst({ username: 'ben' }, identity)).toEqual({
          ok: false,
          error: 'has_users',
        });
        expect([await count('users'), await count('identities')]).toEqual([1, 0]);
      });
    });

    describe('the last active admin', () => {
      const refused = { ok: false, error: 'last_admin' };

      test('can’t be demoted, disabled or deleted', async () => {
        const anna = await createUser({ role: 'admin' });
        await createUser({ username: 'disabled', role: 'admin', status: 'disabled' });
        await createUser({ username: 'ben' });

        expect(await db.users.update(anna.id, { role: 'user' })).toEqual(refused);
        expect(await db.users.update(anna.id, { status: 'disabled' }, 'active')).toEqual(refused);
        expect(await db.users.delete(anna.id)).toEqual(refused);
        expect(await db.users.find(anna.id)).toEqual(anna);
        expect(await db.users.update(anna.id, { role: 'admin', theme: 'dark' })).toMatchObject({
          ok: true,
        });
      });

      test('is no longer the last once there is another', async () => {
        const anna = await createUser({ role: 'admin' });
        const ben = await createUser({ username: 'ben', role: 'admin' });
        expect(await db.users.update(anna.id, { role: 'user' })).toMatchObject({ ok: true });
        expect(await db.users.delete(anna.id)).toEqual({ ok: true });
        expect(await db.users.delete(ben.id)).toEqual(refused);
      });

      test.each([
        ['demote', (one: Database, id: string) => one.users.update(id, { role: 'user' })],
        ['disable', (one: Database, id: string) => one.users.update(id, { status: 'disabled' })],
        ['delete', (one: Database, id: string) => one.users.delete(id)],
      ])('stays when two admins %s each other at the same moment', async (_, act) => {
        const other = await testDatabase.open();
        try {
          const anna = await createUser({ role: 'admin' });
          const ben = await createUser({ username: 'ben', role: 'admin' });
          const results = await Promise.all([act(db, ben.id), act(other, anna.id)]);
          expect(results.filter(({ ok }) => ok)).toHaveLength(1);
          expect(results).toContainEqual(refused);
        } finally {
          await other.close();
        }
      });
    });

    test('a change can be made only while the user has a status', async () => {
      const pending = await createUser({ status: 'pending' });
      const wrong = { ok: false, error: 'wrong_status' };

      expect(await db.users.update(pending.id, { status: 'active' }, 'disabled')).toEqual(wrong);
      expect(await db.users.update(pending.id, {}, 'disabled')).toEqual(wrong);
      expect(await db.users.update(pending.id, { status: 'active' }, 'pending')).toMatchObject({
        user: { status: 'active' },
      });
      // Declined by one admin just after another approved them.
      expect(await db.users.delete(pending.id, 'pending')).toEqual(wrong);
      expect(await db.users.find(pending.id)).toBeDefined();
      expect(await db.users.delete(missingId, 'pending')).toEqual({
        ok: false,
        error: 'not_found',
      });
    });

    test('users are listed a page at a time, with their identities', async () => {
      const anna = await createUser({ username: 'c', displayName: 'anna' });
      const ben = await createUser(
        { username: 'b', displayName: 'Ben', status: 'pending' },
        { issuer: 'i', subject: '1' },
      );
      await createUser({ username: 'a', displayName: 'cat' });
      const byName = { limit: 2, offset: 0, sort: 'displayName', order: 'asc' } as const;
      const list = async (query: Partial<UserListQuery>) => {
        const { items, total } = await db.users.list({ ...byName, limit: 50, ...query });
        return { names: items.map(({ displayName }) => displayName), total };
      };

      expect(await db.users.list(byName)).toEqual({
        items: [
          { ...anna, identities: [] },
          { ...ben, identities: await db.identities.listForUser(ben.id) },
        ],
        total: 3,
      });
      expect(await list({ limit: 2, offset: 2 })).toEqual({ names: ['cat'], total: 3 });
      expect(await list({ offset: 9 })).toEqual({ names: [], total: 3 });
      expect(await list({ order: 'desc' })).toEqual({ names: ['cat', 'Ben', 'anna'], total: 3 });
      expect(await list({ sort: 'username' })).toEqual({ names: ['cat', 'Ben', 'anna'], total: 3 });
      expect(await list({ status: 'pending' })).toEqual({ names: ['Ben'], total: 1 });
    });

    test('users with the same name are listed by ID', async () => {
      const ids: string[] = [];
      for (const username of ['a', 'b', 'c', 'd']) {
        ids.push((await createUser({ username, displayName: 'Same' })).id);
      }
      for (const order of ['asc', 'desc'] as const) {
        const { items } = await db.users.list({ limit: 9, offset: 0, sort: 'displayName', order });
        expect(items.map(({ id }) => id)).toEqual([...ids].sort());
      }
    });

    describe('giving someone a password', () => {
      const identityOf = (subject: string) => ({ issuer: 'https://id.example', subject });
      const changes = {
        passwordHash: 'temporary',
        mustChangePassword: true,
        temporaryPasswordExpiresAt: later,
      };
      const addSession = (userId: string, tokenHash: string) =>
        db.sessions.create({ tokenHash, userId, staysSignedIn: true, expiresAt: later });

      test('replaces their provider identity and ends their sessions, and nobody else’s', async () => {
        const anna = await createUser({ email: 'anna@example.com' }, identityOf('anna'));
        const ben = await createUser({ username: 'ben' }, identityOf('ben'));
        await addSession(anna.id, 'a1');
        await addSession(anna.id, 'a2');
        await addSession(ben.id, 'b');

        const result = await db.users.setPassword(anna.id, changes);
        expect(result).toEqual({
          ok: true,
          user: { ...anna, ...changes, passwordChangedAt: expect.any(String) as string },
        });
        expect(result.ok && result.user).toEqual(await db.users.find(anna.id));
        expect(await db.identities.listForUser(anna.id)).toEqual([]);
        expect(await db.identities.find('https://id.example', 'anna')).toBeUndefined();
        expect([await db.sessions.find('a1'), await db.sessions.find('a2')]).toEqual([
          undefined,
          undefined,
        ]);

        expect(await db.users.find(ben.id)).toEqual(ben);
        expect(await db.identities.listForUser(ben.id)).toHaveLength(1);
        expect(await db.sessions.find('b')).toBeDefined();
      });

      test.each(['identities', 'sessions'])(
        'changes nothing at all if removing their %s fails',
        async (table) => {
          const anna = await createUser({}, identityOf('anna'));
          await addSession(anna.id, 'a');
          // Refuses to let go of the rows.
          await testDatabase.query(
            `CREATE TABLE holder (held text REFERENCES ${table}(${table === 'sessions' ? 'token_hash' : 'id'}))`,
          );
          await testDatabase.query(
            `INSERT INTO holder SELECT ${table === 'sessions' ? 'token_hash' : 'id'} FROM ${table}`,
          );

          await expect(db.users.setPassword(anna.id, changes)).rejects.toThrow(/foreign key/i);
          expect(await db.users.find(anna.id)).toEqual(anna);
          expect(await db.identities.listForUser(anna.id)).toHaveLength(1);
          expect(await db.sessions.find('a')).toBeDefined();
        },
      );

      // SQLite has one writer at a time, so nothing can start in the middle.
      test.runIf(name === 'postgres')(
        'holds up a session that starts in the middle, so that it can be noticed',
        async () => {
          const anna = await createUser({}, identityOf('anna'));
          await testDatabase.query(`
            CREATE FUNCTION wait() RETURNS trigger LANGUAGE plpgsql AS
              $$ BEGIN PERFORM pg_sleep(1); RETURN NULL; END $$;
            CREATE TRIGGER wait AFTER DELETE ON sessions FOR EACH STATEMENT EXECUTE FUNCTION wait()`);
          const switching = db.users.setPassword(anna.id, changes);
          await expect
            .poll(() =>
              testDatabase.query(
                `SELECT pid FROM pg_stat_activity
                 WHERE datname = current_database() AND wait_event = 'PgSleep'`,
              ),
            )
            .toHaveLength(1);

          // Its sessions are gone by now, so whoever starts this one has to see the new password.
          await addSession(anna.id, 'a');
          expect((await db.users.find(anna.id))?.passwordHash).toBe(changes.passwordHash);
          expect(await switching).toMatchObject({ ok: true });
        },
      );

      test('is refused while a provider account waits for approval', async () => {
        const anna = await createUser({ status: 'pending' }, identityOf('anna'));
        await addSession(anna.id, 'a');
        for (const values of [changes, { ...changes, status: 'active' } as const]) {
          expect(await db.users.setPassword(anna.id, values)).toEqual({
            ok: false,
            error: 'wrong_status',
          });
        }
        expect(await db.users.find(anna.id)).toEqual(anna);
        expect(await db.identities.listForUser(anna.id)).toHaveLength(1);
        expect(await db.sessions.find('a')).toBeDefined();
        expect(await db.users.setPassword(missingId, changes)).toEqual({
          ok: false,
          error: 'not_found',
        });
      });

      test('is the only way to one for a provider account', async () => {
        const values = newUser({ passwordHash: 'hash' });
        const never = /never both/;
        await expect(db.users.createFirst(values, identityOf('1'))).rejects.toThrow(never);
        await expect(db.users.create(values, identityOf('1'))).rejects.toThrow(never);
        expect(await db.users.any()).toBe(false);

        const anna = await createUser({}, identityOf('anna'));
        expect(await db.users.replacePassword(anna.id, '', 'hash')).toBeUndefined();
        expect((await db.users.find(anna.id))?.passwordHash).toBeNull();
        expectTypeOf<{ passwordHash: string }>().not.toExtend<UserChanges>();
      });
    });

    test('only a session that stays signed in can be extended', async () => {
      const { id: userId } = await createUser();
      const create = (tokenHash: string, staysSignedIn: boolean, expiresAt: string) =>
        db.sessions.create({ tokenHash, userId, staysSignedIn, expiresAt });
      await create('stays', true, sooner);
      await create('other', true, sooner);
      await create('ends', false, sooner);
      await create('expired', true, new Date(Date.now() - 1).toISOString());

      for (const tokenHash of ['stays', 'ends', 'expired']) {
        await db.sessions.extend(tokenHash, later);
      }
      expect(await db.sessions.find('stays')).toMatchObject({
        staysSignedIn: true,
        expiresAt: later,
      });
      expect(await db.sessions.find('other')).toMatchObject({ expiresAt: sooner });
      expect(await db.sessions.find('ends')).toMatchObject({
        staysSignedIn: false,
        expiresAt: sooner,
      });
      expect(await db.sessions.find('expired')).toBeUndefined();
    });

    test('expired sessions can be cleared away', async () => {
      const { id: userId } = await createUser();
      for (const [tokenHash, expiresAt] of [
        ['current', later],
        ['expired', new Date(Date.now() - 1).toISOString()],
      ] as const) {
        await db.sessions.create({ tokenHash, userId, staysSignedIn: false, expiresAt });
      }
      await db.sessions.deleteExpired();
      expect(await testDatabase.query('SELECT token_hash FROM sessions')).toEqual([
        { token_hash: 'current' },
      ]);
    });

    test('a user’s sessions can be ended, all or all but one', async () => {
      const anna = await createUser();
      const ben = await createUser({ username: 'ben' });
      for (const [tokenHash, { id: userId }] of [
        ['a1', anna],
        ['a2', anna],
        ['b', ben],
      ] as const) {
        await db.sessions.create({ tokenHash, userId, staysSignedIn: true, expiresAt: later });
      }

      await db.sessions.deleteForUser(anna.id, 'a1');
      expect(await db.sessions.find('a1')).toBeDefined();
      expect(await db.sessions.find('a2')).toBeUndefined();
      await db.sessions.deleteForUser(anna.id);
      expect(await db.sessions.find('a1')).toBeUndefined();
      expect(await db.sessions.find('b')).toBeDefined();
    });

    test('a setting can be set and replaced', async () => {
      expect(await db.settings.get('maxUploadBytes')).toBeUndefined();
      await db.settings.set('maxUploadBytes', '1');
      await db.settings.set('maxUploadBytes', '2');
      expect(await db.settings.get('maxUploadBytes')).toBe('2');
    });

    test('an unexpected error does not contain the values in the query', async () => {
      const error: unknown = await db.sessions
        .create({
          tokenHash: 'secret-hash',
          userId: missingId,
          staysSignedIn: true,
          expiresAt: later,
        })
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
