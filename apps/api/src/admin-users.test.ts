import { randomUUID } from 'node:crypto';
import { notFoundBody, type AdminUser } from '@cleffolio/contracts';
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { hashPassword, verifyPassword } from './passwords.ts';
import { hashToken } from './sessions.ts';
import { addProviderUser, addUser, createClient, password, start } from './testing/client.ts';

// Watched, and sometimes made to wait.
vi.mock('./passwords.ts', { spy: true });

const users = '/api/v1/admin/users';
const temporaryPassword = `${password} temporary`;
const ownPassword = `${password} own`;
const day = 24 * 60 * 60_000;

afterEach(() => {
  vi.useRealTimers();
});

const answer = (response: LightMyRequestResponse) => [
  response.statusCode,
  response.body === '' ? null : response.json<unknown>(),
];
const refusedWith = (code: string) => [409, { code }];

/** An admin who is signed in, and someone else who is as well. */
async function startWithAdmin(values?: Parameters<typeof addUser>[1]) {
  const started = await start();
  const { server, client: admin, database } = started;
  const { id: adminId } = await addUser(database, { username: 'admin', role: 'admin' });
  await admin.signIn('admin');
  const { id } = await addUser(database, values);
  const anna = createClient(server);
  await anna.signIn('anna');
  return { ...started, admin, adminId, anna, id };
}

/** Lets a test act between a password being checked and it being replaced. */
function beforeNextHash(act: () => Promise<unknown>) {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  vi.mocked(hashPassword).mockImplementationOnce(async (text) => {
    // The spy is the plain function again by now, so `act` can hash as usual.
    await act();
    resolve(undefined);
    return hashPassword(text);
  });
  return promise;
}

describe('access', () => {
  const body = { username: 'new', role: 'admin', temporaryPassword };
  const routes = (id: string) =>
    [
      ['GET', users],
      ['POST', users, body],
      ['PATCH', `${users}/${id}`, { role: 'admin' }],
      ['POST', `${users}/${id}/approve`],
      ['POST', `${users}/${id}/decline`],
      ['POST', `${users}/${id}/disable`],
      ['POST', `${users}/${id}/enable`],
      ['POST', `${users}/${id}/reset-password`, { temporaryPassword }],
      ['DELETE', `${users}/${id}`],
    ] as const;
  const send = (
    client: ReturnType<typeof createClient>,
    [method, url, payload]: ReturnType<typeof routes>[number],
  ) => {
    if (method === 'GET') return client.get(url);
    if (method === 'DELETE') return client.delete(url);
    return method === 'PATCH' ? client.patch(url, payload) : client.post(url, payload);
  };

  test('every route refuses someone signed out, and hides from a user', async () => {
    const { server, database, anna, id, adminId } = await startWithAdmin();
    const before = await Promise.all([database.users.find(id), database.users.find(adminId)]);
    const signedOut = createClient(server);
    for (const target of [id, adminId]) {
      for (const route of routes(target)) {
        const name = `${route[0]} ${route[1]}`;
        const refused = await send(signedOut, route);
        expect([refused.statusCode, refused.json()], name).toMatchObject([
          401,
          { code: 'unauthenticated' },
        ]);
        expect(answer(await send(anna, route)), name).toEqual([404, notFoundBody]);
      }
    }
    expect(await Promise.all([database.users.find(id), database.users.find(adminId)])).toEqual(
      before,
    );
    expect(await database.users.findByUsername('new')).toBeUndefined();
  });

  test('a user who doesn’t exist gets the standard 404', async () => {
    const { admin } = await startWithAdmin();
    for (const route of routes(randomUUID()).slice(2)) {
      expect(answer(await send(admin, route)), route[1]).toEqual([404, notFoundBody]);
    }
  });
});

test('users are listed with how they sign in, and nothing secret', async () => {
  const { admin, database, id } = await startWithAdmin({
    displayName: 'Anna B',
    email: 'anna@example.com',
  });
  await addProviderUser(database, { username: 'ben', status: 'pending' });

  const response = await admin.get(users);
  expect(answer(response)).toMatchObject([
    200,
    {
      total: 3,
      items: [
        { username: 'admin', role: 'admin', signInMethods: ['password'] },
        {
          id,
          displayName: 'Anna B',
          username: 'anna',
          email: 'anna@example.com',
          role: 'user',
          status: 'active',
          signInMethods: ['password'],
        },
        { username: 'ben', status: 'pending', email: null, signInMethods: ['provider'] },
      ],
    },
  ]);
  expect(response.body).not.toMatch(/argon2|passwordHash|id\.example/);

  const page = await admin.get(`${users}?status=active&sort=username&order=desc&limit=1`);
  expect(page.json()).toMatchObject({ total: 2, items: [{ username: 'anna' }] });
  expect((await admin.get(`${users}?sort=email`)).statusCode).toBe(400);
});

describe('adding a user', () => {
  test('gives a temporary password that lasts 7 days and has to be changed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { server, client: admin, database, log } = await start();
    await addUser(database, { username: 'admin', role: 'admin' });
    await admin.signIn('admin');
    const response = await admin.post(users, {
      username: 'Ben',
      email: 'ben@example.com',
      role: 'user',
      temporaryPassword,
    });
    expect(answer(response)).toMatchObject([
      201,
      {
        username: 'ben',
        displayName: 'ben',
        email: 'ben@example.com',
        role: 'user',
        status: 'active',
        signInMethods: ['password'],
      },
    ]);
    expect(response.body).not.toMatch(/argon2|temporary/);
    expect(log.join('')).not.toMatch(/ben@example|temporary"/);
    expect(log.join('')).not.toContain(temporaryPassword);

    const ben = createClient(server);
    vi.setSystemTime(Date.now() + 7 * day - 1);
    const signedIn = await ben.signIn('ben', true, temporaryPassword);
    expect(answer(signedIn)).toMatchObject([200, { mustChangePassword: true }]);
    vi.setSystemTime(Date.now() + 1);
    const expired = await ben.signIn('ben', true, temporaryPassword);
    expect(answer(expired)).toMatchObject([401, { code: 'temporary_password_expired' }]);
  });

  test('is refused for a name or address in use, or a weak password', async () => {
    const { admin } = await startWithAdmin({ email: 'anna@example.com' });
    const add = (values: object) =>
      admin.post(users, { username: 'ben', role: 'user', temporaryPassword, ...values });

    expect(answer(await add({ username: 'ANNA' }))).toMatchObject(refusedWith('username_taken'));
    expect(answer(await add({ email: 'Anna@Example.com' }))).toMatchObject(
      refusedWith('email_taken'),
    );
    expect((await add({ temporaryPassword: 'short' })).statusCode).toBe(400);
    expect((await add({ email: '' })).json()).toMatchObject({ email: null });
  });
});

describe('a pending user', () => {
  test('is let in when approved, once', async () => {
    const { admin, anna, id } = await startWithAdmin({ status: 'pending' });
    expect((await anna.getMe()).json()).toMatchObject({ status: 'pending' });

    const approved = await admin.post(`${users}/${id}/approve`);
    expect(answer(approved)).toMatchObject([200, { id, status: 'active' }]);
    expect((await anna.getMe()).json()).toMatchObject({ status: 'active' });
    for (const action of ['approve', 'decline']) {
      const again = await admin.post(`${users}/${id}/${action}`);
      expect(answer(again)).toMatchObject(refusedWith('not_pending'));
    }
    expect((await anna.getMe()).statusCode).toBe(200);
  });

  test('is deleted when declined', async () => {
    const { server, admin, database } = await startWithAdmin();
    const { id, token } = await addProviderUser(database, { username: 'ben', status: 'pending' });
    const ben = createClient(server);
    ben.useToken(token);
    expect((await ben.getMe()).json()).toMatchObject({ status: 'pending' });
    expect(answer(await admin.post(`${users}/${id}/decline`))).toEqual([204, null]);
    expect(await database.users.find(id)).toBeUndefined();
    expect(await database.identities.listForUser(id)).toEqual([]);
    expect((await ben.getMe()).statusCode).toBe(401);
  });
});

describe('disabling', () => {
  test('ends their sessions, which enabling doesn’t bring back', async () => {
    const { admin, anna, id } = await startWithAdmin();
    const disabled = await admin.post(`${users}/${id}/disable`);
    expect(answer(disabled)).toMatchObject([200, { id, status: 'disabled' }]);
    const token = anna.token();
    expect((await anna.getMe()).statusCode).toBe(401);
    expect((await anna.signIn('anna')).statusCode).toBe(401);
    expect(answer(await admin.post(`${users}/${id}/disable`))).toMatchObject(
      refusedWith('not_active'),
    );

    const enabled = await admin.post(`${users}/${id}/enable`);
    expect(answer(enabled)).toMatchObject([200, { id, status: 'active' }]);
    anna.useToken(token);
    expect((await anna.getMe()).statusCode).toBe(401);
    expect((await anna.signIn('anna')).statusCode).toBe(200);
    expect(answer(await admin.post(`${users}/${id}/enable`))).toMatchObject(
      refusedWith('not_disabled'),
    );
    expect((await anna.getMe()).statusCode).toBe(200);
  });

  test('removes their sessions itself, without waiting to be undone', async () => {
    const { admin, anna, database, id } = await startWithAdmin();
    expect((await admin.post(`${users}/${id}/disable`)).statusCode).toBe(200);
    // Not through the enable route, which clears sessions too.
    await database.users.update(id, { status: 'active' });
    expect((await anna.getMe()).statusCode).toBe(401);
  });

  test('leaves no session for someone signing in at that moment', async () => {
    const { server, admin, id } = await startWithAdmin();
    const elsewhere = createClient(server);
    // The password is right when it is checked, and the account disabled before the answer.
    vi.mocked(verifyPassword).mockImplementationOnce(async () => {
      expect((await admin.post(`${users}/${id}/disable`)).statusCode).toBe(200);
      return true;
    });
    const response = await elsewhere.signIn('anna');
    expect(answer(response)).toMatchObject([401, { code: 'wrong_credentials' }]);
    expect(response.cookies).toEqual([]);
  });

  test('that was cut short doesn’t leave sessions for when they are enabled', async () => {
    const { admin, anna, database, id } = await startWithAdmin();
    await database.users.update(id, { status: 'disabled' });
    expect((await admin.post(`${users}/${id}/enable`)).statusCode).toBe(200);
    expect((await anna.getMe()).statusCode).toBe(401);
  });
});

describe('resetting a password', () => {
  test('sets a temporary one for 7 days, and ends only that user’s sessions', async () => {
    const { admin, anna, database, id } = await startWithAdmin();
    vi.useFakeTimers({ toFake: ['Date'] });
    const response = await admin.post(`${users}/${id}/reset-password`, { temporaryPassword });
    expect(answer(response)).toMatchObject([200, { id, status: 'active' }]);
    expect(response.body).not.toMatch(/argon2|temporary/);
    expect(await database.users.find(id)).toMatchObject({
      mustChangePassword: true,
      temporaryPasswordExpiresAt: new Date(Date.now() + 7 * day).toISOString(),
    });

    expect((await admin.getMe()).statusCode).toBe(200);
    expect((await anna.getMe()).statusCode).toBe(401);
    expect((await anna.signIn('anna')).statusCode).toBe(401);
    const signedIn = await anna.signIn('anna', true, temporaryPassword);
    expect(answer(signedIn)).toMatchObject([200, { mustChangePassword: true }]);
    const weak = await admin.post(`${users}/${id}/reset-password`, { temporaryPassword: 'short' });
    expect(weak.statusCode).toBe(400);
  });

  test.each(['active', 'disabled'] as const)(
    'switches a provider account that is %s to it',
    async (status) => {
      const { server, admin, database } = await startWithAdmin();
      const { id, token } = await addProviderUser(database, { username: 'ben', status });
      const ben = createClient(server);
      ben.useToken(token);
      const response = await admin.post(`${users}/${id}/reset-password`, { temporaryPassword });
      expect(answer(response)).toMatchObject([200, { id, status, signInMethods: ['password'] }]);
      expect(await database.identities.listForUser(id)).toEqual([]);
      expect(await database.users.find(id)).toMatchObject({ mustChangePassword: true });
      expect(await database.sessions.find(hashToken(token))).toBeUndefined();

      const signedIn = await ben.signIn('ben', true, temporaryPassword);
      expect(signedIn.statusCode).toBe(status === 'active' ? 200 : 401);
    },
  );

  test('is refused for a provider account that is waiting for approval', async () => {
    const { server, admin, database } = await startWithAdmin();
    const { id, token } = await addProviderUser(database, { username: 'ben', status: 'pending' });
    const before = await database.users.find(id);
    const response = await admin.post(`${users}/${id}/reset-password`, { temporaryPassword });
    expect(answer(response)).toEqual([404, notFoundBody]);
    expect(await database.users.find(id)).toEqual(before);
    expect(await database.identities.listForUser(id)).toHaveLength(1);
    const ben = createClient(server);
    ben.useToken(token);
    expect((await ben.getMe()).json()).toMatchObject({ signInMethods: ['provider'] });
  });

  test('is refused for your own account, even with another admin', async () => {
    const { admin, adminId, database } = await startWithAdmin({ role: 'admin' });
    const before = await database.users.find(adminId);
    const response = await admin.post(`${users}/${adminId}/reset-password`, { temporaryPassword });
    expect(answer(response)).toMatchObject(refusedWith('own_account'));
    expect(await database.users.find(adminId)).toEqual(before);
    expect((await admin.getMe()).statusCode).toBe(200);
  });

  test('wins over its user changing it at that moment', async () => {
    const { server, admin, anna, database, id } = await startWithAdmin();
    const elsewhere = createClient(server);
    await elsewhere.signIn('anna');
    const wasReset = beforeNextHash(async () => {
      const reset = await admin.post(`${users}/${id}/reset-password`, { temporaryPassword });
      expect(reset.statusCode).toBe(200);
    });

    const change = await anna.changePassword(password, ownPassword);
    await wasReset;
    expect(answer(change)).toMatchObject(refusedWith('wrong_password'));
    expect((await database.users.find(id))?.temporaryPasswordExpiresAt).not.toBeNull();
    expect((await anna.getMe()).statusCode).toBe(401);
    expect((await elsewhere.getMe()).statusCode).toBe(401);
    expect((await anna.signIn('anna', true, ownPassword)).statusCode).toBe(401);
    const signedIn = await anna.signIn('anna', true, temporaryPassword);
    expect(answer(signedIn)).toMatchObject([200, { mustChangePassword: true }]);
  });

  test('wins when its user’s change is saved first', async () => {
    const { admin, anna, id } = await startWithAdmin();
    const wasChanged = beforeNextHash(async () => {
      expect((await anna.changePassword(password, ownPassword)).statusCode).toBe(200);
    });
    await admin.post(`${users}/${id}/reset-password`, { temporaryPassword });
    await wasChanged;
    expect((await anna.getMe()).statusCode).toBe(401);
    const signedIn = await anna.signIn('anna', true, temporaryPassword);
    expect(answer(signedIn)).toMatchObject([200, { mustChangePassword: true }]);
  });
});

test('of two sessions changing the password at the same moment, one succeeds and stays', async () => {
  const { server, anna } = await startWithAdmin();
  const elsewhere = createClient(server);
  await elsewhere.signIn('anna');
  const wasChanged = beforeNextHash(async () => {
    expect((await elsewhere.changePassword(password, ownPassword)).statusCode).toBe(200);
  });

  const change = await anna.changePassword(password, `${password} other`);
  await wasChanged;
  expect(answer(change)).toMatchObject(refusedWith('wrong_password'));
  expect((await elsewhere.getMe()).statusCode).toBe(200);
  expect((await anna.getMe()).statusCode).toBe(401);
  expect((await anna.signIn('anna', true, ownPassword)).statusCode).toBe(200);
});

test('a role change applies to the next request', async () => {
  const { admin, anna, id } = await startWithAdmin();
  expect((await anna.get(users)).statusCode).toBe(404);
  const promoted = await admin.patch(`${users}/${id}`, { role: 'admin' });
  expect(answer(promoted)).toMatchObject([200, { id, role: 'admin' }]);
  expect((await anna.get(users)).statusCode).toBe(200);
  expect((await admin.patch(`${users}/${id}`, { role: 'user' })).statusCode).toBe(200);
  expect((await anna.get(users)).statusCode).toBe(404);
});

describe('the last active admin', () => {
  test('can’t be demoted, disabled or deleted', async () => {
    const { admin, adminId } = await startWithAdmin();
    const refused = refusedWith('last_admin');
    expect(answer(await admin.patch(`${users}/${adminId}`, { role: 'user' }))).toMatchObject(
      refused,
    );
    expect(answer(await admin.post(`${users}/${adminId}/disable`))).toMatchObject(refused);
    expect((await admin.delete(`${users}/${adminId}`)).statusCode).toBe(409);
    expect((await admin.getMe()).json()).toMatchObject({ role: 'admin', status: 'active' });
  });

  type Client = ReturnType<typeof createClient>;
  test.each([
    ['demote', (client: Client, id: string) => client.patch(`${users}/${id}`, { role: 'user' })],
    ['disable', (client: Client, id: string) => client.post(`${users}/${id}/disable`)],
    ['delete', (client: Client, id: string) => client.delete(`${users}/${id}`)],
  ])('stays when two admins %s each other at the same moment', async (_, act) => {
    const { admin, adminId, anna, id, database } = await startWithAdmin({ role: 'admin' });
    const responses = await Promise.all([act(admin, id), act(anna, adminId)]);
    expect(responses.filter(({ statusCode }) => statusCode < 300)).toHaveLength(1);
    const { items } = await database.users.list({
      limit: 9,
      offset: 0,
      sort: 'username',
      order: 'asc',
      status: 'active',
    });
    expect(items.filter(({ role }) => role === 'admin')).toHaveLength(1);
  });
});

describe('deleting', () => {
  test('removes the user, their identities and sessions, and nobody else', async () => {
    const { server, admin, anna, database } = await startWithAdmin();
    const { id, token } = await addProviderUser(database, { username: 'ben' });
    const { id: otherId } = await addProviderUser(database, { username: 'cat' });
    const ben = createClient(server);
    ben.useToken(token);
    expect((await ben.getMe()).statusCode).toBe(200);
    expect(answer(await admin.delete(`${users}/${id}`))).toEqual([204, null]);
    expect(await database.users.find(id)).toBeUndefined();
    expect(await database.identities.listForUser(id)).toEqual([]);
    expect(await database.identities.listForUser(otherId)).toHaveLength(1);
    expect((await ben.getMe()).statusCode).toBe(401);
    expect((await anna.getMe()).statusCode).toBe(200);
    expect((await admin.get(users)).json<{ items: AdminUser[] }>().items).toHaveLength(3);
  });

  test('at the moment they sign in leaves them signed out, with the usual answer', async () => {
    const { server, admin, id } = await startWithAdmin();
    const elsewhere = createClient(server);
    // The password is right when it is checked, and the account deleted before the answer.
    vi.mocked(verifyPassword).mockImplementationOnce(async () => {
      expect((await admin.delete(`${users}/${id}`)).statusCode).toBe(204);
      return true;
    });
    const response = await elsewhere.signIn('anna');
    expect(answer(response)).toMatchObject([401, { code: 'wrong_credentials' }]);
    expect(response.cookies).toEqual([]);
  });

  test('is refused for your own account, even with another admin', async () => {
    const { admin, adminId } = await startWithAdmin({ role: 'admin' });
    expect(answer(await admin.delete(`${users}/${adminId}`))).toMatchObject(
      refusedWith('own_account'),
    );
    expect((await admin.getMe()).statusCode).toBe(200);
  });
});
