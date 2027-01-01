import type { LightMyRequestResponse } from 'fastify';
import { describe, expect, test } from 'vitest';
import { addUser, createClient, password, start } from './testing/client.ts';

const newPassword = `${password} new`;
const wrongPassword = `${password}x`;

const answerOf = (response: LightMyRequestResponse) => [
  response.statusCode,
  response.statusCode < 300 ? 'ok' : response.json<{ code: string }>().code,
];

type Client = ReturnType<typeof createClient>;
const changeEmail = (client: Client, email: string | null, currentPassword = password) =>
  client.post('/api/v1/me/email', { email, currentPassword });

describe('every route', () => {
  const routes = [
    ['PATCH', '/api/v1/me', { displayName: 'Someone', theme: 'dark' }],
    ['POST', '/api/v1/me/email', { email: 'new@example.com', currentPassword: password }],
    ['POST', '/api/v1/me/password', { currentPassword: password, newPassword }],
  ] as const;
  const send = (client: Client, [method, url, body]: readonly [string, string, object]) =>
    method === 'PATCH' ? client.patch(url, body) : client.post(url, body);

  test.each(routes)('%s %s refuses someone who is signed out', async (...route) => {
    const { client, database } = await start();
    const before = await addUser(database);
    expect(answerOf(await send(client, route))).toEqual([401, 'unauthenticated']);
    expect(await database.users.find(before.id)).toEqual(before);
  });

  test.each(routes)('%s %s refuses someone waiting for approval', async (...route) => {
    const { client, database } = await start();
    await addUser(database, { status: 'pending' });
    await client.signIn('anna');
    expect(answerOf(await send(client, route))).toEqual([403, 'account_pending']);
  });

  test.each(routes)('%s %s leaves other users as they are', async (method, url, body) => {
    const { client, database } = await start();
    const other = await addUser(database, { username: 'ben', email: 'ben@example.com' });
    await addUser(database);
    await client.signIn('anna');
    const aimed = { ...body, id: other.id, userId: other.id, username: 'ben' };
    await send(client, [method, url, aimed]);
    expect(await database.users.find(other.id)).toEqual(other);
  });

  test('only replacing a temporary password works for someone who has one', async () => {
    const { client, database } = await start();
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

    const refused = await changeEmail(client, 'new@example.com', wrongPassword);
    expect(answerOf(refused)).toEqual([409, 'wrong_password']);
    const without = await client.post('/api/v1/me/email', { email: 'new@example.com' });
    expect(answerOf(without)).toEqual([400, 'invalid_request']);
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
  const { server, client, database } = await start();
  await addUser(database);
  await client.signIn('anna');
  for (const attempt of [
    () => changeEmail(client, 'new@example.com', wrongPassword),
    () => client.changePassword(wrongPassword, newPassword),
    () => changeEmail(client, 'new@example.com', wrongPassword),
    () => client.changePassword(wrongPassword, newPassword),
  ]) {
    expect(answerOf(await attempt())).toEqual([409, 'wrong_password']);
  }
  expect((await createClient(server).signIn('anna', true, wrongPassword)).statusCode).toBe(401);

  const blocked = [429, 'too_many_attempts'];
  expect(answerOf(await changeEmail(client, 'new@example.com'))).toEqual(blocked);
  expect(answerOf(await client.changePassword(password, newPassword))).toEqual(blocked);
  expect((await createClient(server).signIn('anna')).statusCode).toBe(429);
});

test('someone who signs in through the provider can change their name, but no email or password', async () => {
  const { client, database } = await start();
  const { id } = await addUser(database, { email: 'anna@example.com' });
  await client.signIn('anna');
  await database.users.update(id, { passwordHash: null });
  await database.identities.create({ userId: id, issuer: 'https://p.test', subject: 'anna' });
  const before = await database.users.find(id);

  for (const currentPassword of ['', password]) {
    for (const response of [
      await changeEmail(client, 'new@example.com', currentPassword),
      await changeEmail(client, null, currentPassword),
      await client.changePassword(currentPassword, newPassword),
    ]) {
      expect(answerOf(response)).toEqual([409, 'provider_account']);
    }
  }
  expect(await database.users.find(id)).toEqual(before);
  const named = await client.patch('/api/v1/me', { displayName: 'Anna Berg', theme: 'dark' });
  expect(named.json()).toMatchObject({
    displayName: 'Anna Berg',
    theme: 'dark',
    signInMethods: ['provider'],
  });
});
