import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { verifyPassword } from './passwords.ts';
import { addUser, createClient, password, start } from './testing/client.ts';

// Watched, not replaced.
vi.mock('./passwords.ts', { spy: true });

const wrong = `${password}x`;
const minute = 60_000;
const tooMany = { code: 'too_many_attempts' };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});
const pass = (milliseconds: number) => vi.setSystemTime(Date.now() + milliseconds);

type Client = ReturnType<typeof createClient>;

/** Fails to sign in `times` times, each of which must have been checked. */
async function fail(client: Client, username: string, times: number): Promise<void> {
  for (let time = 0; time < times; time += 1) {
    expect((await client.signIn(username, true, wrong)).statusCode).toBe(401);
  }
}

/** Uses up the 20 failures of an address, without blocking any one username. */
async function failWithManyNames(client: Client, times = 20): Promise<void> {
  for (let time = 0; time < times; time += 1) await fail(client, `name-${String(time)}`, 1);
}

describe('5 failures for one username from one address', () => {
  test.each(['anna', 'nobody'])('block %s there for 15 minutes', async (username) => {
    const { server, client, database } = await start();
    await addUser(database);
    await addUser(database, { username: 'ben' });
    await fail(client, username, 5);

    vi.mocked(verifyPassword).mockClear();
    const refused = await client.signIn(username.toUpperCase());
    expect([refused.statusCode, refused.json()]).toMatchObject([429, tooMany]);
    expect(refused.cookies).toEqual([]);
    expect(verifyPassword).not.toHaveBeenCalled();
    // Another username here, and this one from elsewhere.
    expect((await client.signIn('ben')).statusCode).toBe(200);
    const elsewhere = createClient(server, { address: '192.0.2.7' });
    const status = username === 'anna' ? 200 : 401;
    expect((await elsewhere.signIn(username)).statusCode).toBe(status);

    // Trying again meanwhile doesn't make it longer.
    pass(15 * minute - 1);
    expect((await client.signIn(username)).statusCode).toBe(429);
    pass(1);
    expect((await client.signIn(username)).statusCode).toBe(status);
  });

  test('block it for 15 minutes from the last one, not the first', async () => {
    const { client, database } = await start();
    await addUser(database);
    await fail(client, 'anna', 4);
    pass(14 * minute);
    await fail(client, 'anna', 1);

    pass(14 * minute);
    expect((await client.signIn('anna')).statusCode).toBe(429);
    pass(minute);
    expect((await client.signIn('anna')).statusCode).toBe(200);
  });

  test('don’t block it when they are spread over more than 15 minutes', async () => {
    const { client, database } = await start();
    await addUser(database);
    await fail(client, 'anna', 4);
    pass(15 * minute);
    await fail(client, 'anna', 4);
    expect((await client.signIn('anna')).statusCode).toBe(200);
  });

  test('include wrong current passwords when changing it', async () => {
    const { server, client, database } = await start();
    await addUser(database);
    await client.signIn('anna');
    await fail(createClient(server), 'anna', 3);
    for (const current of [wrong, undefined]) {
      const response = await client.changePassword(current, `${password}!`);
      expect([response.statusCode, response.json()]).toMatchObject([
        409,
        { code: 'wrong_password' },
      ]);
    }

    const refused = await client.changePassword(password, `${password}!`);
    expect([refused.statusCode, refused.json()]).toMatchObject([429, tooMany]);
    expect((await client.signIn('anna')).statusCode).toBe(429);
  });
});

test('of 20 wrong passwords for one username at the same moment, 5 are checked', async () => {
  const { server, database } = await start();
  await addUser(database);
  vi.mocked(verifyPassword).mockClear();
  const responses = await Promise.all(
    Array.from({ length: 20 }, () => createClient(server).signIn('anna', true, wrong)),
  );

  const statuses = responses.map(({ statusCode }) => statusCode);
  expect(statuses.filter((status) => status === 401)).toHaveLength(5);
  expect(statuses.filter((status) => status === 429)).toHaveLength(15);
  expect(verifyPassword).toHaveBeenCalledTimes(5);
});

test('right passwords don’t count, and neither does a fault in the server', async () => {
  const { client, database } = await start();
  await addUser(database);
  for (let time = 0; time < 6; time += 1) {
    expect((await client.signIn('anna')).statusCode).toBe(200);
    vi.mocked(verifyPassword).mockRejectedValueOnce(new Error('Out of memory'));
    expect((await client.signIn('anna')).statusCode).toBe(500);
  }
});

describe('20 failures from one address', () => {
  test('are not passed by attempts at the same moment', async () => {
    const { server, database } = await start();
    await addUser(database);
    vi.mocked(verifyPassword).mockClear();
    const responses = await Promise.all(
      Array.from({ length: 30 }, (_, index) =>
        createClient(server).signIn(`name-${String(index)}`, true, wrong),
      ),
    );

    const statuses = responses.map(({ statusCode }) => statusCode);
    expect(statuses.filter((status) => status === 401)).toHaveLength(20);
    expect(statuses.filter((status) => status === 429)).toHaveLength(10);
    expect(verifyPassword).toHaveBeenCalledTimes(20);
  });

  test('block all of it for 15 minutes, and no other', async () => {
    const { server, client, database } = await start();
    await addUser(database);
    await failWithManyNames(client);

    const refused = await client.signIn('anna');
    expect([refused.statusCode, refused.json()]).toMatchObject([429, tooMany]);
    const elsewhere = createClient(server, { address: '192.0.2.7' });
    expect((await elsewhere.signIn('anna')).statusCode).toBe(200);

    pass(15 * minute - 1);
    expect((await client.signIn('anna')).statusCode).toBe(429);
    pass(1);
    expect((await client.signIn('anna')).statusCode).toBe(200);
  });

  test('include names that break the username rule, which are not looked up', async () => {
    const { client, database, log } = await start();
    await addUser(database);
    const findByUsername = vi.spyOn(database.users, 'findByUsername');
    // The same one each time, because it has no limit of its own.
    await fail(client, 'anna@example.com', 20);

    expect(findByUsername).not.toHaveBeenCalled();
    expect(log.join('')).not.toContain('anna@example.com');
    expect((await client.signIn('anna')).statusCode).toBe(429);
  });
});

describe('the address', () => {
  const proxy = '172.18.0.2';
  const through = (caller: string) => ({
    address: proxy,
    headers: { 'x-forwarded-for': caller },
  });

  test('is the caller’s, behind a proxy in TRUST_PROXY', async () => {
    const { server, database } = await start({ trustedProxies: ['172.18.0.0/16'] });
    await addUser(database);
    // A caller can add addresses of their own, but only in front of the one the proxy adds.
    for (let time = 0; time < 5; time += 1) {
      const caller = `198.51.100.${String(time)}, 192.0.2.1`;
      await fail(createClient(server, through(caller)), 'anna', 1);
    }

    const statusFrom = async (caller: string) =>
      (await createClient(server, through(caller)).signIn('anna')).statusCode;
    expect(await statusFrom('192.0.2.1')).toBe(429);
    expect(await statusFrom('192.0.2.2')).toBe(200);
  });

  test.each([[], ['10.0.0.0/8']])(
    'ignores forwarded headers from anyone else',
    async (...trustedProxies: string[]) => {
      const { server, database } = await start({ trustedProxies });
      await addUser(database);
      for (let time = 0; time < 5; time += 1) {
        await fail(createClient(server, through(`192.0.2.${String(time)}`)), 'anna', 1);
      }
      const response = await createClient(server, through('192.0.2.9')).signIn('anna');
      expect(response.statusCode).toBe(429);
    },
  );
});
