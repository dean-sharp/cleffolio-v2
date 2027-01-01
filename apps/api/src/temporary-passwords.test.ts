import type { Database } from '@cleffolio/db';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { verifyPassword } from './passwords.ts';
import { addProviderUser, addUser, createClient, password, start } from './testing/client.ts';

// Watched, and once made to wait.
vi.mock('./passwords.ts', { spy: true });

const newPassword = `${password} new`;
const day = 24 * 60 * 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});
const pass = (milliseconds: number) => vi.setSystemTime(Date.now() + milliseconds);

const addTemporaryUser = (database: Database) =>
  addUser(database, {
    mustChangePassword: true,
    temporaryPasswordExpiresAt: new Date(Date.now() + 7 * day).toISOString(),
  });

test('a temporary password works for 7 days, and only the right one is told it expired', async () => {
  const { client, database } = await start();
  const { id } = await addTemporaryUser(database);
  pass(7 * day - 1);
  const response = await client.signIn('anna');
  expect([response.statusCode, response.json()]).toMatchObject([200, { mustChangePassword: true }]);
  await client.signOut();

  pass(1);
  const expired = await client.signIn('anna');
  expect(expired.statusCode).toBe(401);
  expect(expired.json()).toMatchObject({ code: 'temporary_password_expired' });
  expect(expired.cookies).toEqual([]);
  const wrong = await client.signIn('anna', true, `${password}x`);
  expect([wrong.statusCode, wrong.json()]).toMatchObject([401, { code: 'wrong_credentials' }]);
  await database.users.update(id, { status: 'disabled' });
  expect((await client.signIn('anna')).json()).toMatchObject({ code: 'wrong_credentials' });
});

test('the right password of a disabled account counts as a failure', async () => {
  const { client, database } = await start();
  await addUser(database, { status: 'disabled' });
  for (let time = 0; time < 5; time += 1) {
    expect((await client.signIn('anna')).statusCode).toBe(401);
  }
  // Otherwise the limit would show that the password was right.
  expect((await client.signIn('anna')).statusCode).toBe(429);
});

describe('changing a password', () => {
  test('replaces a temporary one for good, and ends only their other sessions', async () => {
    const { server, client, database, log } = await start();
    const { id } = await addTemporaryUser(database);
    await addUser(database, { username: 'ben' });
    const [elsewhere, ben] = [createClient(server), createClient(server)];
    await client.signIn('anna');
    await elsewhere.signIn('anna');
    await ben.signIn('ben');

    pass(day);
    const response = await client.changePassword(password, newPassword);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      id,
      mustChangePassword: false,
      passwordChangedAt: new Date().toISOString(),
    });
    expect(response.body).not.toContain('argon2');
    expect((await database.users.find(id))?.temporaryPasswordExpiresAt).toBeNull();
    expect((await client.getMe()).statusCode).toBe(200);
    expect((await elsewhere.getMe()).statusCode).toBe(401);
    expect((await ben.getMe()).statusCode).toBe(200);
    expect(log.join('')).not.toContain(password);

    pass(7 * day);
    expect((await elsewhere.signIn('anna')).statusCode).toBe(401);
    expect((await elsewhere.signIn('anna', true, newPassword)).statusCode).toBe(200);
    // Nobody else's password changed.
    expect((await ben.signIn('ben')).statusCode).toBe(200);
  });

  test('leaves no session for someone signing in with the old one at that moment', async () => {
    const { server, client, database } = await start();
    await addTemporaryUser(database);
    await client.signIn('anna');
    const elsewhere = createClient(server);
    // The password is right when it is checked, and changed before the answer.
    vi.mocked(verifyPassword).mockImplementationOnce(async () => {
      expect((await client.changePassword(password, newPassword)).statusCode).toBe(200);
      return true;
    });

    const response = await elsewhere.signIn('anna');
    expect([response.statusCode, response.json()]).toMatchObject([
      401,
      { code: 'wrong_credentials' },
    ]);
    expect(response.cookies).toEqual([]);
    expect((await elsewhere.getMe()).statusCode).toBe(401);
    expect((await client.getMe()).statusCode).toBe(200);
  });

  test('is refused if the temporary one expired since signing in', async () => {
    const { client, database } = await start();
    await addTemporaryUser(database);
    await client.signIn('anna');
    pass(7 * day);

    const wrong = await client.changePassword(`${password}x`, newPassword);
    expect([wrong.statusCode, wrong.json()]).toMatchObject([409, { code: 'wrong_password' }]);
    const expired = await client.changePassword(password, newPassword);
    expect([expired.statusCode, expired.json()]).toMatchObject([
      409,
      { code: 'temporary_password_expired' },
    ]);
    expect((await client.getMe()).json()).toMatchObject({ mustChangePassword: true });
    expect((await client.signOut()).statusCode).toBe(204);
  });

  test('is refused if the new one is the same, or breaks the rule', async () => {
    const { client, database } = await start();
    await addTemporaryUser(database);
    await client.signIn('anna');

    const same = await client.changePassword(password, password);
    expect([same.statusCode, same.json()]).toMatchObject([409, { code: 'password_unchanged' }]);
    expect((await client.changePassword(password, 'short')).statusCode).toBe(400);
    expect((await client.getMe()).json()).toMatchObject({ mustChangePassword: true });
  });

  test('is refused when signed out, waiting for approval, or without a password', async () => {
    const { client, database } = await start();
    expect((await client.changePassword(password, newPassword)).statusCode).toBe(401);

    await addUser(database, { status: 'pending' });
    await client.signIn('anna');
    const pending = await client.changePassword(password, newPassword);
    expect([pending.statusCode, pending.json()]).toMatchObject([403, { code: 'account_pending' }]);

    client.useToken((await addProviderUser(database, { username: 'ben' })).token);
    const without = await client.changePassword(password, newPassword);
    expect([without.statusCode, without.json()]).toMatchObject([409, { code: 'provider_account' }]);
  });
});
