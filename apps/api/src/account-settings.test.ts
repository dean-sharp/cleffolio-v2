import type { ProviderReturn } from '@cleffolio/contracts';
import type { Database } from '@cleffolio/db';
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { hashPassword } from './passwords.ts';
import { startedCookie } from './provider-sign-in.ts';
import { addUser, createClient, password, start } from './testing/client.ts';
import type { Faults, TestPerson } from './testing/provider.ts';
import { anna, appUrl, ben, startWithProvider } from './testing/with-provider.ts';

// Made to wait in one test.
vi.mock('./passwords.ts', { spy: true });

const minute = 60_000;
const newPassword = `${password} new`;
const wrongPassword = `${password}x`;

beforeEach(() => {
  // A whole second, because a provider says no more exactly than that when someone signed in.
  vi.useFakeTimers({ toFake: ['Date'], now: Math.ceil(Date.now() / 1000) * 1000 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const pass = (milliseconds: number) => vi.setSystemTime(Date.now() + milliseconds);

const answerOf = (response: LightMyRequestResponse) => [
  response.statusCode,
  response.statusCode < 300 ? 'ok' : response.json<{ code: string }>().code,
];

type Client = ReturnType<typeof createClient>;
const changeEmail = (client: Client, email: string | null, currentPassword?: string) =>
  client.post('/api/v1/me/email', { email, currentPassword });
const link = (client: Client, currentPassword?: string) =>
  client.post('/api/v1/me/provider/link', { currentPassword });
const unlink = (client: Client, currentPassword?: string) =>
  client.post('/api/v1/me/provider/unlink', { currentPassword });
const confirm = (client: Client, purpose = 'change_email') =>
  client.post('/api/v1/me/provider/confirm', { purpose });

const returned = (result: ProviderReturn) => `${appUrl}/settings?providerReturn=${result}`;

/** The app with a provider, and ways to go there from settings and come back. */
async function startSettings() {
  const started = await startWithProvider();
  const { provider, client, database } = started;
  // So that nobody else is the first user.
  await addUser(database, { username: 'the-admin', role: 'admin' });
  const comeBack = async (
    left: LightMyRequestResponse,
    person: TestPerson,
    faults?: Faults,
    as = client,
  ) => {
    expect(left.statusCode).toBe(200);
    const { address } = left.json<{ address: string }>();
    const response = await as.get(provider.approve(address, person, faults).replace(appUrl, ''));
    expect(response.statusCode).toBe(302);
    return response.headers.location;
  };
  return { ...started, comeBack };
}

/** Someone who signed in through the provider, and has no password. */
async function startWithoutPassword() {
  const started = await startSettings();
  await started.signIn(anna);
  const user = await started.database.users.findByUsername('anna');
  return { ...started, id: user?.id ?? '' };
}

describe('every route', () => {
  const routes = [
    ['PATCH', '/api/v1/me', { displayName: 'Someone', theme: 'dark' }],
    ['POST', '/api/v1/me/email', { email: 'new@example.com', currentPassword: password }],
    ['POST', '/api/v1/me/password', { currentPassword: password, newPassword }],
    ['POST', '/api/v1/me/provider/link', { currentPassword: password }],
    ['POST', '/api/v1/me/provider/confirm', { purpose: 'change_email' }],
    ['POST', '/api/v1/me/provider/unlink', { currentPassword: password }],
  ] as const;
  const send = (client: Client, [method, url, body]: readonly [string, string, object]) =>
    method === 'PATCH' ? client.patch(url, body) : client.post(url, body);

  test.each(routes)('%s %s refuses someone who is signed out', async (...route) => {
    const { client, database } = await startSettings();
    const before = await addUser(database);
    expect(answerOf(await send(client, route))).toEqual([401, 'unauthenticated']);
    expect(await database.users.find(before.id)).toEqual(before);
  });

  test.each(routes)('%s %s refuses someone waiting for approval', async (...route) => {
    const { client, database } = await startSettings();
    await addUser(database, { status: 'pending' });
    await client.signIn('anna');
    expect(answerOf(await send(client, route))).toEqual([403, 'account_pending']);
  });

  test.each(routes)('%s %s leaves other users as they are', async (method, url, body) => {
    const { client, database } = await startSettings();
    const other = await addUser(database, { username: 'ben', email: 'ben@example.com' });
    await database.identities.create({ userId: other.id, issuer: 'https://p.test', subject: 'b' });
    await addUser(database);
    await client.signIn('anna');
    const aimed = { ...body, id: other.id, userId: other.id, username: 'ben' };
    await send(client, [method, url, aimed]);
    expect(await database.users.find(other.id)).toEqual(other);
    expect(await database.identities.listForUser(other.id)).toHaveLength(1);
  });

  test('only replacing a temporary password works for someone who has one', async () => {
    const { client, database } = await startSettings();
    await addUser(database, { mustChangePassword: true });
    await client.signIn('anna');
    for (const route of routes) {
      if (route[1] === '/api/v1/me/password') continue;
      expect(answerOf(await send(client, route))).toEqual([403, 'password_change_required']);
    }
    expect((await client.changePassword(password, newPassword)).statusCode).toBe(200);
  });
});

describe('name and theme', () => {
  test('are changed one at a time, on every device', async () => {
    const { server, client, database } = await start();
    await addUser(database, { displayName: 'Anna' });
    const elsewhere = createClient(server);
    await client.signIn('anna');
    await elsewhere.signIn('anna');

    const themed = await client.patch('/api/v1/me', { theme: 'dark' });
    expect(themed.json()).toMatchObject({ theme: 'dark', displayName: 'Anna' });
    const named = await client.patch('/api/v1/me', { displayName: '  Anna Berg ' });
    expect(named.json()).toMatchObject({ theme: 'dark', displayName: 'Anna Berg' });
    expect(named.body).not.toContain('argon2');
    expect((await elsewhere.getMe()).json()).toEqual(named.json());
    expect((await client.patch('/api/v1/me', {})).json()).toEqual(named.json());
  });

  test.each([
    { displayName: '' },
    { displayName: '   ' },
    { displayName: 'a'.repeat(51) },
    { theme: 'blue' },
  ])('%j is refused', async (body) => {
    const { client, database } = await start();
    const { id } = await addUser(database, { displayName: 'Anna' });
    await client.signIn('anna');
    expect(answerOf(await client.patch('/api/v1/me', body))).toEqual([400, 'invalid_request']);
    expect(await database.users.find(id)).toMatchObject({ displayName: 'Anna', theme: 'device' });
  });
});

describe('changing an email address', () => {
  test('needs the current password, and can remove the address', async () => {
    const { client, database, log } = await start();
    await addUser(database, { email: 'old@example.com' });
    await client.signIn('anna');

    for (const wrong of [wrongPassword, undefined]) {
      const refused = await changeEmail(client, 'new@example.com', wrong);
      expect(answerOf(refused)).toEqual([409, 'wrong_password']);
    }
    expect((await client.getMe()).json()).toMatchObject({ email: 'old@example.com' });
    const changed = await changeEmail(client, 'New@Example.com', password);
    expect(changed.json()).toMatchObject({ email: 'new@example.com' });
    expect((await changeEmail(client, '', password)).json()).toMatchObject({ email: null });
    expect(answerOf(await changeEmail(client, 'not one', password))).toEqual([
      400,
      'invalid_request',
    ]);
    expect(log.join('')).not.toMatch(/example\.com/i);
  });

  test('is refused for an address in use, whatever its case', async () => {
    const { client, database } = await start();
    await addUser(database);
    await addUser(database, { username: 'ben', email: 'ben@example.com' });
    await client.signIn('anna');
    expect(answerOf(await changeEmail(client, 'BEN@example.com', password))).toEqual([
      409,
      'email_taken',
    ]);
    expect((await client.getMe()).json()).toMatchObject({ email: null });
  });

  test('of two people who take an address at the same moment, one gets it', async () => {
    const { server, database } = await start();
    const clients = await Promise.all(
      ['anna', 'ben'].map(async (username) => {
        await addUser(database, { username });
        const client = createClient(server);
        await client.signIn(username);
        return client;
      }),
    );
    const responses = await Promise.all(
      clients.map((client) => changeEmail(client, 'same@example.com', password)),
    );
    expect(responses.map(answerOf).sort()).toEqual([
      [200, 'ok'],
      [409, 'email_taken'],
    ]);
  });
});

test('wrong current passwords count towards the sign-in limits, wherever they are typed', async () => {
  const { server, client, database } = await startSettings();
  await addUser(database);
  await client.signIn('anna');
  for (const attempt of [
    () => changeEmail(client, 'new@example.com', wrongPassword),
    () => client.changePassword(wrongPassword, newPassword),
    () => link(client, wrongPassword),
  ]) {
    expect(answerOf(await attempt())).toEqual([409, 'wrong_password']);
  }
  const { id } = (await client.getMe()).json<{ id: string }>();
  await database.identities.create({ userId: id, issuer: 'https://p.test', subject: 'anna' });
  expect(answerOf(await unlink(client, wrongPassword))).toEqual([409, 'wrong_password']);
  expect((await createClient(server).signIn('anna', true, wrongPassword)).statusCode).toBe(401);

  const blocked = [429, 'too_many_attempts'];
  expect(answerOf(await changeEmail(client, 'new@example.com', password))).toEqual(blocked);
  expect(answerOf(await client.changePassword(password, newPassword))).toEqual(blocked);
  expect(answerOf(await unlink(client, password))).toEqual(blocked);
  expect((await createClient(server).signIn('anna')).statusCode).toBe(429);
});

describe('linking the provider', () => {
  async function startWithPassword() {
    const started = await startSettings();
    const user = await addUser(started.database, { email: 'mine@example.com' });
    await started.client.signIn('anna');
    return { ...started, user };
  }

  test('needs the current password, and then gives a second way in', async () => {
    const { client, comeBack, signIn } = await startWithPassword();
    expect(answerOf(await link(client))).toEqual([409, 'wrong_password']);
    expect(await comeBack(await link(client, password), ben)).toBe(returned('linked'));
    const me = (await client.getMe()).json<{ id: string }>();
    expect(me).toMatchObject({
      username: 'anna',
      // The provider's own name and address are not taken over.
      email: 'mine@example.com',
      signInMethods: ['password', 'provider'],
    });
    await client.signOut();
    await signIn(ben);
    expect((await client.getMe()).json()).toMatchObject({ id: me.id });
    expect(answerOf(await link(client, password))).toEqual([409, 'provider_already_linked']);
  });

  test('is refused for an account at the provider that belongs to someone else', async () => {
    const { server, client, database, user, comeBack, provider } = await startWithPassword();
    const other = createClient(server);
    const left = await other.get('/api/v1/auth/provider?keepSignedIn=true');
    await other.get(provider.approve(left.headers.location ?? '', ben).replace(appUrl, ''));
    expect((await other.getMe()).statusCode).toBe(200);

    expect(await comeBack(await link(client, password), ben)).toBe(returned('provider_taken'));
    expect(await database.identities.listForUser(user.id)).toEqual([]);
    expect((await client.getMe()).json()).toMatchObject({ id: user.id });
  });

  test('works only in the session that gave the password, once, and for 10 minutes', async () => {
    const { server, client, database, user, comeBack, provider } = await startWithPassword();
    const linked = () => database.identities.listForUser(user.id);

    const other = createClient(server);
    await other.signIn('anna');
    const left = await link(client, password);
    other.useStartedValue(client.startedValue());
    expect(await comeBack(left, ben, undefined, other)).toBe(returned('provider_expired'));

    const late = await link(client, password);
    const lateValue = client.startedValue();
    pass(10 * minute);
    client.useStartedValue(lateValue);
    expect(await comeBack(late, ben)).toBe(returned('provider_expired'));

    const signedOut = await link(client, password);
    const value = client.startedValue();
    await client.signOut();
    client.useStartedValue(value);
    expect(await comeBack(signedOut, ben)).toBe(returned('provider_expired'));
    expect((await client.getMe()).statusCode).toBe(401);

    await client.signIn('anna');
    const cancelled = await link(client, password);
    const { address } = cancelled.json<{ address: string }>();
    const response = await client.get(provider.refuse(address).replace(appUrl, ''));
    expect(response.headers.location).toBe(returned('provider_cancelled'));
    expect(await linked()).toEqual([]);
  });

  test('can’t be had by changing the cookie of an ordinary sign-in', async () => {
    const { client, database, user, provider, leave } = await startWithPassword();
    const address = await leave();
    const value = JSON.parse(
      Buffer.from(client.startedValue() ?? '', 'base64url').toString(),
    ) as object;
    client.useStartedValue(
      Buffer.from(JSON.stringify({ ...value, isTrip: true })).toString('base64url'),
    );
    const response = await client.get(provider.approve(address, ben).replace(appUrl, ''));
    expect(response.headers.location).toBe(returned('provider_expired'));
    expect(await database.identities.listForUser(user.id)).toEqual([]);
  });

  test('is undone by a password that changed in the meantime', async () => {
    const { client, database, user, comeBack } = await startWithPassword();
    const left = await link(client, password);
    await database.users.update(user.id, { passwordHash: await hashPassword(newPassword) });
    expect(await comeBack(left, ben)).toBe(returned('provider_expired'));
    expect(await database.identities.listForUser(user.id)).toEqual([]);
  });

  test('says so when the provider answers wrongly or can’t be reached', async () => {
    const { client, comeBack, fetched, log } = await startWithPassword();
    const left = await link(client, password);
    expect(await comeBack(left, ben, { wrongKey: true })).toBe(returned('provider_failed'));
    expect(log.join('')).toContain('Coming back from the provider to settings failed');
    expect(log.join('')).not.toContain('ben@');
    expect(client.startedValue()).toBeUndefined();

    const unreached = await startWithPassword();
    fetched.mockRejectedValue(new TypeError('fetch failed'));
    expect(answerOf(await link(unreached.client, password))).toEqual([409, 'provider_unreachable']);
    expect(unreached.client.startedValue()).toBeUndefined();
  });

  test('is not found without a provider', async () => {
    const { client, database } = await start();
    await addUser(database);
    await client.signIn('anna');
    expect(answerOf(await link(client, password))).toEqual([404, 'not_found']);
    expect(answerOf(await confirm(client))).toEqual([404, 'not_found']);
  });
});

describe('unlinking the provider', () => {
  test('needs the current password, and ends that way of signing in', async () => {
    const { client, comeBack, database } = await startSettings();
    const { id } = await addUser(database);
    await client.signIn('anna');
    expect(answerOf(await unlink(client, password))).toEqual([409, 'provider_not_linked']);
    await comeBack(await link(client, password), ben);

    expect(answerOf(await unlink(client))).toEqual([409, 'wrong_password']);
    expect(await database.identities.listForUser(id)).toHaveLength(1);
    expect((await unlink(client, password)).json()).toMatchObject({ signInMethods: ['password'] });
    expect(await database.identities.listForUser(id)).toEqual([]);
  });

  test('is refused if there is no password, even after signing in again', async () => {
    const { client, comeBack } = await startWithoutPassword();
    await comeBack(await confirm(client), anna);
    expect(answerOf(await unlink(client))).toEqual([409, 'last_sign_in_method']);
    expect((await client.getMe()).json()).toMatchObject({ signInMethods: ['provider'] });
  });
});

describe('someone without a password', () => {
  test('changes their email within 5 minutes of signing in again', async () => {
    const { client, comeBack } = await startWithoutPassword();
    // Having signed in just now isn't signing in again.
    expect(answerOf(await changeEmail(client, 'new@example.com'))).toEqual([409, 'sign_in_again']);
    expect(await comeBack(await confirm(client), anna)).toBe(returned('confirmed_change_email'));
    pass(5 * minute - 1);
    expect((await changeEmail(client, 'new@example.com')).json()).toMatchObject({
      email: 'new@example.com',
    });
    pass(1);
    expect(answerOf(await changeEmail(client, 'b@example.com'))).toEqual([409, 'sign_in_again']);
  });

  test('sets a first password, which ends their other sessions', async () => {
    const { server, client, comeBack, provider } = await startWithoutPassword();
    const elsewhere = createClient(server);
    const left = await elsewhere.get('/api/v1/auth/provider?keepSignedIn=true');
    await elsewhere.get(provider.approve(left.headers.location ?? '', anna).replace(appUrl, ''));
    expect((await elsewhere.getMe()).statusCode).toBe(200);

    expect(answerOf(await client.changePassword(undefined, newPassword))).toEqual([
      409,
      'sign_in_again',
    ]);
    expect(await comeBack(await confirm(client, 'set_password'), anna)).toBe(
      returned('confirmed_set_password'),
    );
    // Another session of theirs hasn't confirmed anything.
    expect(answerOf(await elsewhere.changePassword(undefined, newPassword))).toEqual([
      409,
      'sign_in_again',
    ]);
    expect((await client.changePassword(undefined, newPassword)).json()).toMatchObject({
      signInMethods: ['password', 'provider'],
      mustChangePassword: false,
      passwordChangedAt: new Date().toISOString(),
    });
    expect((await elsewhere.getMe()).statusCode).toBe(401);
    expect((await elsewhere.signIn('anna', true, newPassword)).statusCode).toBe(200);
    // From now on, it takes the password.
    expect(answerOf(await changeEmail(client, 'b@example.com'))).toEqual([409, 'wrong_password']);
  });

  test('has to sign in with their own account at the provider', async () => {
    const { client, comeBack, id } = await startWithoutPassword();
    expect(await comeBack(await confirm(client), ben)).toBe(returned('provider_other_account'));
    expect(answerOf(await changeEmail(client, 'new@example.com'))).toEqual([409, 'sign_in_again']);
    expect((await client.getMe()).json()).toMatchObject({ id });
  });

  const minutesAgo = (minutes: number) => Math.floor((Date.now() - minutes * minute) / 1000);

  test('is asked to really sign in, and for when that was', async () => {
    const { client } = await startWithoutPassword();
    const { address } = (await confirm(client)).json<{ address: string }>();
    const query = new URL(address).searchParams;
    expect(query.get('max_age')).toBe('0');
    expect(JSON.parse(query.get('claims') ?? '')).toEqual({
      id_token: { auth_time: { essential: true } },
    });
  });

  test('has 5 minutes from when they signed in, not from when they came back', async () => {
    const { client, comeBack } = await startWithoutPassword();
    const signedInAt = minutesAgo(0);
    pass(4 * minute);
    expect(await comeBack(await confirm(client), { ...anna, auth_time: signedInAt })).toBe(
      returned('confirmed_change_email'),
    );
    pass(minute - 1);
    expect((await changeEmail(client, 'new@example.com')).statusCode).toBe(200);
    pass(1);
    expect(answerOf(await changeEmail(client, 'b@example.com'))).toEqual([409, 'sign_in_again']);
    expect(answerOf(await client.changePassword(undefined, newPassword))).toEqual([
      409,
      'sign_in_again',
    ]);
  });

  test('has no longer than 5 minutes if the provider’s clock is fast', async () => {
    const { client, comeBack } = await startWithoutPassword();
    await comeBack(await confirm(client), { ...anna, auth_time: minutesAgo(-10) });
    pass(5 * minute);
    expect(answerOf(await changeEmail(client, 'b@example.com'))).toEqual([409, 'sign_in_again']);
  });

  test.each<[string, () => Faults, ProviderReturn]>([
    [
      'they signed in 5 minutes ago',
      () => ({ idToken: { auth_time: minutesAgo(5) } }),
      'provider_not_recent',
    ],
    [
      'the provider doesn’t say when they signed in',
      () => ({ idToken: { auth_time: undefined } }),
      'provider_time_missing',
    ],
  ])('is refused if %s', async (_, faults, result) => {
    const { client, comeBack, database, id } = await startWithoutPassword();
    const before = await database.users.find(id);
    for (const purpose of ['change_email', 'set_password']) {
      expect(await comeBack(await confirm(client, purpose), anna, faults())).toBe(returned(result));
    }
    expect(answerOf(await changeEmail(client, 'new@example.com'))).toEqual([409, 'sign_in_again']);
    expect(answerOf(await client.changePassword(undefined, newPassword))).toEqual([
      409,
      'sign_in_again',
    ]);
    expect(await database.users.find(id)).toEqual(before);
  });

  test('can’t confirm without a linked provider', async () => {
    const { client, database } = await startSettings();
    await addUser(database);
    await client.signIn('anna');
    expect(answerOf(await confirm(client))).toEqual([409, 'provider_not_linked']);
    expect(client.startedValue()).toBeUndefined();
  });

  describe('whose password an admin resets while they set a first one', () => {
    const temporary = `${password} temporary`;

    async function startReset() {
      const started = await startWithoutPassword();
      const admin = createClient(started.server);
      await admin.signIn('the-admin');
      await started.comeBack(await confirm(started.client, 'set_password'), anna);
      const reset = async () => {
        const response = await admin.post(`/api/v1/admin/users/${started.id}/reset-password`, {
          temporaryPassword: temporary,
        });
        expect(response.statusCode).toBe(200);
      };
      return { ...started, reset };
    }

    async function expectTemporary(
      { server, client }: Awaited<ReturnType<typeof startReset>>,
      database: Database,
      id: string,
    ) {
      expect(await database.users.find(id)).toMatchObject({ mustChangePassword: true });
      expect((await client.getMe()).statusCode).toBe(401);
      const next = createClient(server);
      expect((await next.signIn('anna', true, newPassword)).statusCode).toBe(401);
      expect((await next.signIn('anna', true, temporary)).json()).toMatchObject({
        mustChangePassword: true,
      });
    }

    test('has the temporary one, if the reset comes first', async () => {
      const started = await startReset();
      const { client, database, id, reset } = started;
      // The user is known to have no password by then, and their own isn't stored yet.
      vi.mocked(hashPassword).mockImplementationOnce(async () => {
        await reset();
        return 'their own';
      });
      expect(answerOf(await client.changePassword(undefined, newPassword))).toEqual([
        409,
        'wrong_password',
      ]);
      await expectTemporary(started, database, id);
    });

    test('has the temporary one, if the reset comes last', async () => {
      const started = await startReset();
      const { client, database, id, reset } = started;
      const replace = database.users.replacePassword.bind(database.users);
      // Stored, but not answered yet.
      vi.spyOn(database.users, 'replacePassword').mockImplementationOnce(async (...values) => {
        const updated = await replace(...values);
        await reset();
        return updated;
      });
      expect((await client.changePassword(undefined, newPassword)).statusCode).toBe(200);
      await expectTemporary(started, database, id);
    });
  });
});

test('the provider cookie of settings is as private as that of signing in', async () => {
  const { client, database } = await startSettings();
  await addUser(database);
  await client.signIn('anna');
  const cookie = (await link(client, password)).cookies.find(({ name }) => name === startedCookie);
  expect(cookie).toMatchObject({
    path: '/api/v1/auth/provider',
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    maxAge: 600,
  });
});
