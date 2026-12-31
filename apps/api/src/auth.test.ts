import { createHash, randomUUID } from 'node:crypto';
import { notFoundBody } from '@cleffolio/contracts';
import type { Database, NewUser, User } from '@cleffolio/db';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { hashPassword, verifyPassword } from './passwords.ts';
import type { ServerOptions } from './server.ts';
import { createSessions, sessionCookie, signedInUser } from './sessions.ts';
import { createTestServer, sameOrigin } from './testing/server.ts';

// Watched, not replaced.
vi.mock('./passwords.ts', { spy: true });

const password = `${randomUUID()} Aa1`;
const wrongCredentials = {
  code: 'wrong_credentials',
  message: 'The username or password is wrong',
};
const signedOut = { code: 'unauthenticated', message: 'Nobody is signed in' };

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

const cookieOf = (response: LightMyRequestResponse) =>
  response.cookies.find(({ name }) => name === sessionCookie);

/** Keeps the session cookie, as a browser does. */
function createClient(server: FastifyInstance) {
  let token: string | undefined;
  const send = async (method: 'GET' | 'POST', url: string, payload?: object) => {
    const response = await server.inject({
      method,
      url,
      headers: sameOrigin,
      ...(payload && { payload }),
      ...(token !== undefined && { cookies: { [sessionCookie]: token } }),
    });
    const cookie = cookieOf(response);
    if (cookie) token = cookie.value || undefined;
    return response;
  };
  return {
    get: (url: string) => send('GET', url),
    post: (url: string, payload?: object) => send('POST', url, payload),
    signIn: (username: string, keepSignedIn = true, text = password) =>
      send('POST', '/api/v1/auth/sign-in', { username, password: text, keepSignedIn }),
    signOut: () => send('POST', '/api/v1/auth/sign-out'),
    getMe: () => send('GET', '/api/v1/me'),
    token: () => token ?? '',
    useToken: (value: string) => {
      token = value;
    },
  };
}

async function addUser(database: Database, values: Partial<NewUser> = {}): Promise<User> {
  const passwordHash = await hashPassword(password);
  const result = await database.users.create({
    username: 'anna',
    role: 'user',
    status: 'active',
    passwordHash,
    ...values,
  });
  if (!result.ok) throw new Error(result.error);
  return result.user;
}

async function start(options?: Partial<ServerOptions>) {
  const testServer = await createTestServer(options);
  return { ...testServer, client: createClient(testServer.server) };
}

describe('setup', () => {
  const account = { username: 'Anna', email: 'Anna@example.com', password };

  test('creates an active admin and signs them in, only while there are no users', async () => {
    const { client, database } = await start();
    expect((await client.get('/api/v1/auth/options')).json()).toEqual({
      needsSetup: true,
      requiresHttps: true,
      provider: null,
    });

    const created = await client.post('/api/v1/auth/setup', account);
    const user = await database.users.findByUsername('anna');
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({
      id: user?.id,
      username: 'anna',
      displayName: 'anna',
      email: 'anna@example.com',
      role: 'admin',
      status: 'active',
      signInMethods: ['password'],
      theme: 'device',
      mustChangePassword: false,
      passwordChangedAt: user?.createdAt,
    });
    expect(cookieOf(created)?.maxAge).toBe((30 * day) / 1000);
    expect((await client.getMe()).json()).toEqual(created.json());

    expect((await client.get('/api/v1/auth/options')).json()).toMatchObject({ needsSetup: false });
    const again = await client.post('/api/v1/auth/setup', { ...account, username: 'ben' });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ code: 'already_set_up' });
    expect(again.cookies).toEqual([]);
    expect(await database.users.findByUsername('ben')).toBeUndefined();
  });

  test('is refused once there is any user, whatever they are', async () => {
    const { client, database } = await start();
    await addUser(database, { status: 'disabled' });
    expect((await client.post('/api/v1/auth/setup', account)).statusCode).toBe(409);
  });

  test('of several at the same moment, one succeeds and one admin is created', async () => {
    const { server, database } = await start();
    // As if none of them had seen another's user, so that only the database can stop them.
    vi.spyOn(database.users, 'any').mockResolvedValue(false);
    const responses = await Promise.all(
      ['a', 'b', 'c'].map((letter) =>
        createClient(server).post('/api/v1/auth/setup', { username: letter.repeat(3), password }),
      ),
    );

    expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409, 409]);
    const users = await database.users.list({
      limit: 10,
      offset: 0,
      sort: 'username',
      order: 'asc',
    });
    expect(users.total).toBe(1);
  });

  test('needs a password that follows the rule', async () => {
    const { client, database } = await start();
    const response = await client.post('/api/v1/auth/setup', { ...account, password: 'short' });
    expect(response.statusCode).toBe(400);
    expect(await database.users.any()).toBe(false);
  });
});

describe('signing in', () => {
  test('works with the username in any case, and the right password', async () => {
    const { client, database } = await start();
    const user = await addUser(database);
    const response = await client.signIn('ANNA');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: user.id, username: 'anna' });
    expect(response.body).not.toContain('argon2');
    expect((await client.getMe()).statusCode).toBe(200);
  });

  test('every reason to refuse looks the same', async () => {
    const { client, database } = await start();
    await addUser(database);
    await addUser(database, { username: 'disabled', status: 'disabled' });
    await addUser(database, { username: 'provider-only', passwordHash: null });

    const refused = [
      await client.signIn('anna', true, `${password}x`),
      await client.signIn('anna', true, ''),
      await client.signIn('nobody'),
      await client.signIn('disabled'),
      await client.signIn('provider-only'),
      await client.signIn('anna@example.com'),
      await client.signIn(''),
      await client.signIn('a\u0000b'),
      await client.signIn('x'.repeat(10_000)),
    ];
    for (const response of refused) {
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual(wrongCredentials);
      expect(response.cookies).toEqual([]);
      expect({ ...response.headers, date: '' }).toEqual({ ...refused[0]?.headers, date: '' });
    }
  });

  // Otherwise the time taken would tell which names exist. This checks the work, not the time.
  test.each(['anna', 'nobody', 'anna@example.com', 'disabled', 'provider-only'])(
    'checks a password hash before refusing %s',
    async (username) => {
      const { client, database } = await start();
      await addUser(database);
      await addUser(database, { username: 'disabled', status: 'disabled' });
      await addUser(database, { username: 'provider-only', passwordHash: null });
      vi.mocked(verifyPassword).mockClear();

      expect((await client.signIn(username, true, `${password}x`)).statusCode).toBe(401);
      expect(verifyPassword).toHaveBeenCalledExactlyOnceWith(
        `${password}x`,
        expect.stringMatching(/^\$argon2id\$/),
      );
    },
  );

  test('neither the token nor the password is stored or logged', async () => {
    const { client, database, log } = await start();
    const { id } = await addUser(database);
    const create = vi.spyOn(database.sessions, 'create');
    await client.signIn('anna');
    await client.getMe();

    const token = client.token();
    expect(token).toMatch(/^[\w-]{43}$/);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    expect(create.mock.calls).toEqual([[expect.objectContaining({ tokenHash, userId: id })]]);
    expect(await database.sessions.find(token)).toBeUndefined();
    expect((await database.users.find(id))?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(log.join('')).not.toContain(token);
    expect(log.join('')).not.toContain(password);
  });

  test('replaces the session that this browser had, and clears expired ones away', async () => {
    const { client, database } = await start();
    await addUser(database);
    const deleteExpired = vi.spyOn(database.sessions, 'deleteExpired');
    await client.signIn('anna');
    const first = client.token();
    await client.signIn('anna');
    const second = client.token();

    expect(second).not.toBe(first);
    expect(deleteExpired).toHaveBeenCalledTimes(2);
    client.useToken(first);
    expect((await client.getMe()).statusCode).toBe(401);
    client.useToken(second);
    expect((await client.getMe()).statusCode).toBe(200);
  });
});

describe('the session cookie', () => {
  test.each([
    { allowHttp: false, secure: true },
    { allowHttp: true, secure: undefined },
  ])('with ALLOW_HTTP $allowHttp, Secure is $secure', async ({ allowHttp, secure }) => {
    const { client, database } = await start({ allowHttp });
    await addUser(database);
    const cookie = cookieOf(await client.signIn('anna'));

    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
    expect(cookie?.secure).toBe(secure);
    expect((await client.get('/api/v1/auth/options')).json()).toMatchObject({
      requiresHttps: !allowHttp,
    });
  });

  test('ends with the browser unless they stay signed in', async () => {
    const { client, database } = await start();
    await addUser(database);
    const cookie = cookieOf(await client.signIn('anna', false));
    expect(cookie).toBeDefined();
    expect(cookie).not.toHaveProperty('maxAge');
    expect(cookie).not.toHaveProperty('expires');
  });
});

describe('how long a session lasts', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const pass = (milliseconds: number) => vi.setSystemTime(Date.now() + milliseconds);

  test('staying signed in: 30 days from the last use', async () => {
    const { client, database } = await start();
    await addUser(database);
    await client.signIn('anna');

    for (let use = 0; use < 3; use += 1) {
      pass(30 * day - minute);
      const response = await client.getMe();
      expect(response.statusCode).toBe(200);
      // The browser has to keep the cookie for longer too.
      expect(cookieOf(response)?.maxAge).toBe((30 * day) / 1000);
    }
    pass(30 * day);
    expect((await client.getMe()).json()).toEqual(signedOut);
  });

  test('use within a minute isn’t recorded again', async () => {
    const { client, database } = await start();
    await addUser(database);
    const extend = vi.spyOn(database.sessions, 'extend');
    await client.signIn('anna');

    pass(minute - 1);
    expect((await client.getMe()).cookies).toEqual([]);
    expect(extend).not.toHaveBeenCalled();
    pass(1);
    expect((await client.getMe()).cookies).toHaveLength(1);
    await client.getMe();
    expect(extend).toHaveBeenCalledTimes(1);
  });

  test('otherwise: 12 hours from signing in, however much it is used', async () => {
    const { client, database } = await start();
    await addUser(database);
    await client.signIn('anna', false);

    pass(12 * hour - 1);
    const response = await client.getMe();
    expect(response.statusCode).toBe(200);
    expect(response.cookies).toEqual([]);
    pass(1);
    expect((await client.getMe()).statusCode).toBe(401);
  });
});

test('signing out ends that session on the server, and no other', async () => {
  const { server, client, database } = await start();
  await addUser(database);
  const elsewhere = createClient(server);
  await client.signIn('anna');
  await elsewhere.signIn('anna');
  const token = client.token();

  const response = await client.signOut();
  expect(response.statusCode).toBe(204);
  expect(cookieOf(response)).toMatchObject({ value: '', path: '/', expires: new Date(0) });
  client.useToken(token);
  expect((await client.getMe()).statusCode).toBe(401);
  expect((await elsewhere.getMe()).statusCode).toBe(200);
});

test('signing out also succeeds when nobody is signed in', async () => {
  const { client } = await start();
  expect((await client.signOut()).statusCode).toBe(204);
});

describe('a change that may have come from another site', () => {
  const host = 'music.example:3000';
  test.each([
    { name: 'neither header', headers: {}, status: 403 },
    { name: 'the app’s own page', headers: { 'sec-fetch-site': 'same-origin' }, status: 204 },
    { name: 'another site', headers: { 'sec-fetch-site': 'cross-site' }, status: 403 },
    { name: 'a neighbour', headers: { 'sec-fetch-site': 'same-site' }, status: 403 },
    { name: 'the address bar', headers: { 'sec-fetch-site': 'none' }, status: 403 },
    { name: 'the same origin', headers: { origin: `http://${host}` }, status: 204 },
    { name: 'HTTPS in front', headers: { origin: `https://${host}` }, status: 204 },
    { name: 'another origin', headers: { origin: 'http://evil.example:3000' }, status: 403 },
    { name: 'another port', headers: { origin: 'http://music.example:8080' }, status: 403 },
    { name: 'a hidden origin', headers: { origin: 'null' }, status: 403 },
    {
      name: 'headers that disagree',
      headers: { 'sec-fetch-site': 'cross-site', origin: `http://${host}` },
      status: 403,
    },
  ])('$name: $status', async ({ headers, status }) => {
    const { server } = await createTestServer();
    const url = '/api/v1/auth/sign-out';
    const response = await server.inject({ method: 'POST', url, headers: { host, ...headers } });

    expect(response.statusCode).toBe(status);
    if (status === 403) expect(response.json()).toMatchObject({ code: 'csrf_failed' });
  });

  test('has no effect, and is refused before anything else is checked', async () => {
    const { server, client, database } = await start();
    await addUser(database);
    await client.signIn('anna');
    const cookies = { [sessionCookie]: client.token() };
    const refused = await server.inject({ method: 'POST', url: '/api/v1/auth/sign-out', cookies });
    expect(refused.statusCode).toBe(403);
    expect((await client.getMe()).statusCode).toBe(200);

    const invalid = await server.inject({ method: 'POST', url: '/api/v1/auth/setup', payload: {} });
    expect(invalid.statusCode).toBe(403);
  });

  test.each(['POST', 'PUT', 'PATCH', 'DELETE'] as const)('covers %s', async (method) => {
    const { server } = await createTestServer();
    const url = '/api/v1/test/change';
    server.route({ method, url, handler: (_request, reply) => reply.code(204).send() });

    const refused = await server.inject({ method, url });
    expect([refused.statusCode, refused.json()]).toMatchObject([403, { code: 'csrf_failed' }]);
    expect((await server.inject({ method, url, headers: sameOrigin })).statusCode).toBe(204);
  });

  test('an unknown path is still not found', async () => {
    const { server } = await createTestServer();
    const response = await server.inject({ method: 'POST', url: '/api/unknown' });
    expect([response.statusCode, response.json()]).toEqual([404, notFoundBody]);
  });
});

describe('guards', () => {
  async function startWithGuards() {
    const started = await start();
    const { requireSignedIn, requireAdmin } = createSessions(started.database, {
      allowHttp: false,
    });
    started.server.get('/api/v1/test/user', { onRequest: requireSignedIn }, (request) => ({
      id: signedInUser(request).id,
    }));
    started.server.get('/api/v1/test/admin', { onRequest: requireAdmin }, (request) => ({
      id: signedInUser(request).id,
    }));
    return started;
  }
  const paths = ['/api/v1/test/user', '/api/v1/test/admin'];

  test('signed out, or with a made-up token, gets 401', async () => {
    const { client } = await startWithGuards();
    for (const token of ['', 'made-up']) {
      client.useToken(token);
      for (const path of [...paths, '/api/v1/me']) {
        const response = await client.get(path);
        expect([response.statusCode, response.json()]).toEqual([401, signedOut]);
      }
    }
  });

  test('a user gets the standard 404 from an admin route', async () => {
    const { client, database } = await startWithGuards();
    const { id } = await addUser(database);
    await client.signIn('anna');

    expect((await client.get('/api/v1/test/user')).json()).toEqual({ id });
    const refused = await client.get('/api/v1/test/admin');
    const missing = await client.get('/api/v1/test/missing');
    expect([refused.statusCode, refused.body]).toEqual([404, missing.body]);
    expect(refused.json()).toEqual(notFoundBody);
  });

  test('an admin gets both, until their role or status changes', async () => {
    const { client, database } = await startWithGuards();
    await addUser(database, { username: 'other', role: 'admin' });
    const { id } = await addUser(database, { role: 'admin' });
    await client.signIn('anna');
    for (const path of paths) expect((await client.get(path)).json()).toEqual({ id });

    await database.users.update(id, { role: 'user' });
    expect((await client.get('/api/v1/test/admin')).statusCode).toBe(404);
    await database.users.update(id, { status: 'disabled' });
    expect((await client.get('/api/v1/test/user')).statusCode).toBe(401);
  });

  test('someone waiting for approval can only see who they are', async () => {
    const { client, database } = await startWithGuards();
    await addUser(database, { role: 'admin', status: 'pending' });
    await client.signIn('anna');

    expect((await client.getMe()).json()).toMatchObject({ status: 'pending' });
    for (const path of paths) {
      const response = await client.get(path);
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ code: 'account_pending' });
    }
  });
});
