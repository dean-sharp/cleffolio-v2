import type { ProviderSignInProblem } from '@cleffolio/contracts';
import type { Database } from '@cleffolio/db';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ProviderConfig } from './config.ts';
import { hashPassword } from './passwords.ts';
import { pageOfApp, startedCookie } from './provider-sign-in.ts';
import { createSessions } from './sessions.ts';
import { addUser, cookieOf, createClient, password, start } from './testing/client.ts';
import { createTestProvider, type Faults, type TestPerson } from './testing/provider.ts';

const minute = 60_000;
const day = 24 * 60 * minute;
const appUrl = 'https://cleffolio.test';

const config: ProviderConfig = {
  issuer: new URL('https://provider.test'),
  clientId: 'cleffolio',
  clientSecret: 'a secret: 100%',
  name: 'Our house',
  allowlist: { emails: ['anna@example.com'], domains: ['allowed.example'] },
  appUrl,
};

const anna: TestPerson = {
  sub: 'subject-anna',
  email: 'Anna@example.com',
  email_verified: true,
  name: 'Anna Berg',
  preferred_username: 'anna',
};
const ben: TestPerson = {
  sub: 'subject-ben',
  email: 'ben@other.example',
  email_verified: true,
  name: 'Ben',
  preferred_username: 'ben',
};

type ProviderOptions = Partial<Parameters<typeof createTestProvider>[0]>;

/** The app and a provider, which gets every request that would otherwise leave this computer. */
async function startWithProvider(options: ProviderOptions = {}) {
  const provider = createTestProvider({
    ...config,
    issuer: config.issuer.href,
    ...options,
  });
  const fetched = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation((input, init) => provider.handle(new Request(input, init)));
  const started = await start({ provider: config });
  const { client } = started;

  const leave = async (query = 'keepSignedIn=true') => {
    const response = await client.get(`/api/v1/auth/provider?${query}`);
    expect(response.statusCode).toBe(302);
    return response.headers.location ?? '';
  };
  const comeBack = async (address: string) => {
    const response = await client.get(address.replace(appUrl, ''));
    expect(response.statusCode).toBe(302);
    return response;
  };
  const signIn = async (person: TestPerson, faults?: Faults, query?: string) =>
    comeBack(provider.approve(await leave(query), person, faults));
  return { ...started, provider, fetched, leave, comeBack, signIn };
}

/** With an admin, so that the next person isn't the first. */
async function startWithAdmin(options?: ProviderOptions) {
  const started = await startWithProvider(options);
  const admin = await addUser(started.database, {
    username: 'the-admin',
    email: 'admin@example.com',
    role: 'admin',
  });
  const countUsers = async () =>
    (await started.database.users.list({ limit: 1, offset: 0, sort: 'username', order: 'asc' }))
      .total;
  return { ...started, admin, countUsers };
}

const withProblem = (problem: ProviderSignInProblem, page = '/') =>
  `${appUrl}${page}${page.includes('?') ? '&' : '?'}signInProblem=${problem}`;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('without a provider', () => {
  test('both routes are not found, and the options have none', async () => {
    const { client } = await start();
    for (const path of ['?keepSignedIn=true', '/callback?code=a&state=b']) {
      expect((await client.get(`/api/v1/auth/provider${path}`)).statusCode).toBe(404);
    }
    expect((await client.get('/api/v1/auth/options')).json()).toMatchObject({ provider: null });
  });
});

describe('who gets an account', () => {
  test('the first user becomes an active admin, whatever the allowlist says', async () => {
    const { client, signIn } = await startWithProvider();
    expect((await client.get('/api/v1/auth/options')).json()).toMatchObject({
      needsSetup: true,
      provider: { name: 'Our house' },
    });

    expect((await signIn(ben)).headers.location).toBe(`${appUrl}/`);
    expect((await client.getMe()).json()).toMatchObject({
      username: 'ben',
      displayName: 'Ben',
      email: 'ben@other.example',
      role: 'admin',
      status: 'active',
      signInMethods: ['provider'],
      passwordChangedAt: null,
    });
  });

  test.each([
    ['anna@example.com', 'active'],
    ['ANNA@EXAMPLE.COM', 'active'],
    ['someone@Allowed.example', 'active'],
    ['someone@example.com', 'pending'],
    ['someone@sub.allowed.example', 'pending'],
    ['someone@notallowed.example', 'pending'],
  ])('%s is %s', async (email, status) => {
    const { client, signIn } = await startWithAdmin();
    await signIn({ ...anna, email });
    expect((await client.getMe()).json()).toMatchObject({
      email: email.toLowerCase(),
      role: 'user',
      status,
    });
  });

  test.each([false, undefined, 'true' as unknown as boolean])(
    'an address whose verification is %s is neither matched nor stored',
    async (verified) => {
      const { client, signIn } = await startWithAdmin();
      await signIn({ sub: 'a', email: 'anna@example.com', email_verified: verified as boolean });
      expect((await client.getMe()).json()).toMatchObject({
        username: 'user',
        displayName: 'user',
        email: null,
        status: 'pending',
      });
    },
  );

  test('someone pending can only see who they are and sign out', async () => {
    const { client, server, database, signIn } = await startWithAdmin();
    const { requireSignedIn } = createSessions(database, { allowHttp: false });
    server.get('/api/v1/test/user', { onRequest: requireSignedIn }, () => ({}));
    await signIn(ben);

    for (const response of [
      await client.get('/api/v1/test/user'),
      await client.changePassword(password, 'aB3 aB3 aB3 aB3'),
    ]) {
      expect([response.statusCode, response.json()]).toMatchObject([
        403,
        { code: 'account_pending' },
      ]);
    }
    expect((await client.getMe()).statusCode).toBe(200);
    expect((await client.signOut()).statusCode).toBe(204);
    expect((await client.getMe()).statusCode).toBe(401);
  });

  test('details that are only at the userinfo address are used', async () => {
    const { client, signIn } = await startWithAdmin({ detailsIn: 'userinfo' });
    await signIn(anna);
    expect((await client.getMe()).json()).toMatchObject({
      username: 'anna',
      displayName: 'Anna Berg',
      email: 'anna@example.com',
      status: 'active',
    });
  });

  test('coming back gives the same account, even if everything but the subject changed', async () => {
    const { client, signIn, countUsers } = await startWithAdmin();
    await signIn(anna);
    const before = (await client.getMe()).json<object>();
    await client.signOut();
    await signIn({ sub: anna.sub, email: 'new@other.example', email_verified: true, name: 'New' });
    // The name is theirs to change here, but the address always comes from the provider.
    expect((await client.getMe()).json()).toEqual({ ...before, email: 'new@other.example' });
    expect(await countUsers()).toBe(2);
  });

  test.each<[string, TestPerson]>([
    ['not verified', { ...anna, email: 'new@example.com', email_verified: false }],
    ['missing', { sub: anna.sub }],
    ['not an address', { ...anna, email: 'new' }],
    ['used by another account', { ...anna, email: 'ADMIN@example.com' }],
  ])('coming back with an address that is %s keeps the old one', async (_, person) => {
    const { client, signIn } = await startWithAdmin();
    await signIn(anna);
    const before: unknown = (await client.getMe()).json();
    await client.signOut();
    expect((await signIn(person)).headers.location).toBe(`${appUrl}/`);
    expect((await client.getMe()).json()).toEqual(before);
  });

  test('a new address that is only at the userinfo address is taken over too', async () => {
    const { client, signIn } = await startWithAdmin({ detailsIn: 'userinfo' });
    await signIn(anna);
    await signIn({ ...anna, email: 'New@Example.com' });
    expect((await client.getMe()).json()).toMatchObject({ email: 'new@example.com' });
  });

  test('a new address on the allowlist doesn’t let in someone who is waiting', async () => {
    const { client, signIn } = await startWithAdmin();
    await signIn(ben);
    await signIn({ ...ben, email: 'ben@allowed.example' });
    expect((await client.getMe()).json()).toMatchObject({
      email: 'ben@allowed.example',
      status: 'pending',
    });
  });

  test('an address that another account uses gets no account and joins none', async () => {
    const { client, database, signIn, admin, countUsers } = await startWithAdmin();
    const response = await signIn({ ...anna, email: 'Admin@Example.com' });
    expect(response.headers.location).toBe(withProblem('email_in_use'));
    expect(cookieOf(response)).toBeUndefined();
    expect((await client.getMe()).statusCode).toBe(401);
    expect(await countUsers()).toBe(1);
    expect(await database.identities.listForUser(admin.id)).toEqual([]);
  });

  test('a disabled user is refused', async () => {
    const { client, database, signIn } = await startWithAdmin();
    await signIn(anna);
    const user = await database.users.findByUsername('anna');
    await database.users.update(user?.id ?? '', { status: 'disabled' });
    const response = await signIn(anna);
    expect(response.headers.location).toBe(withProblem('account_disabled'));
    expect(cookieOf(response)).toBeUndefined();
    expect((await client.getMe()).statusCode).toBe(401);
  });

  describe('after a switch to a password', () => {
    const switchAnna = async (database: Database) => {
      const user = await database.users.findByUsername('anna');
      const changes = { passwordHash: await hashPassword(password) };
      expect(await database.users.setPassword(user?.id ?? '', changes)).toMatchObject({ ok: true });
      return user?.id;
    };

    test('the provider doesn’t open the account, but the password does', async () => {
      const { client, database, signIn, countUsers } = await startWithAdmin();
      await signIn(anna);
      const id = await switchAnna(database);
      expect((await client.getMe()).statusCode).toBe(401);

      const response = await signIn(anna);
      expect(response.headers.location).toBe(withProblem('email_in_use'));
      expect((await client.getMe()).statusCode).toBe(401);
      expect(await countUsers()).toBe(2);
      expect(await database.identities.listForUser(id ?? '')).toEqual([]);

      // Without the address, they are someone new.
      await signIn({ ...anna, email_verified: false });
      expect((await client.getMe()).json()).toMatchObject({ username: 'anna2', status: 'pending' });
      expect((await client.signIn('anna')).json()).toMatchObject({
        id,
        signInMethods: ['password'],
      });
    });

    test.each(['identity', 'user', 'session'] as const)(
      'a provider sign-in that had got as far as the %s opens nothing',
      async (step) => {
        const { client, database, signIn } = await startWithAdmin();
        await signIn(anna);
        await client.signOut();
        if (step === 'identity') {
          const find = database.identities.find.bind(database.identities);
          vi.spyOn(database.identities, 'find').mockImplementationOnce(async (...args) => {
            const identity = await find(...args);
            await switchAnna(database);
            return identity;
          });
        } else {
          const create = database.sessions.create.bind(database.sessions);
          vi.spyOn(database.sessions, 'create').mockImplementationOnce(async (values) => {
            if (step === 'user') await switchAnna(database);
            const session = await create(values);
            if (step === 'session') await switchAnna(database);
            return session;
          });
        }
        const response = await signIn(anna);
        expect(response.headers.location).toMatch(/signInProblem=/);
        expect(cookieOf(response)).toBeUndefined();
        expect((await client.getMe()).statusCode).toBe(401);
      },
    );
  });

  test('the same person twice at the same moment gets one account', async () => {
    const { server, database, provider, countUsers } = await startWithAdmin();
    // Neither goes on until both have looked for the account, so both have to try to create it.
    const find = database.identities.find.bind(database.identities);
    const { promise: bothLooked, resolve } = Promise.withResolvers<undefined>();
    const found: unknown[] = [];
    vi.spyOn(database.identities, 'find').mockImplementation(async (issuer, subject) => {
      const identity = await find(issuer, subject);
      found.push(identity);
      if (found.length === 2) resolve(undefined);
      await bothLooked;
      return identity;
    });
    const finish = async () => {
      const client = createClient(server);
      const left = await client.get('/api/v1/auth/provider?keepSignedIn=true');
      const back = provider.approve(left.headers.location ?? '', anna);
      return () => client.get(back.replace(appUrl, ''));
    };
    const both = [await finish(), await finish()];
    const responses = await Promise.all(both.map((run) => run()));
    expect(found.slice(0, 2)).toEqual([undefined, undefined]);
    expect(responses.map(({ headers }) => headers.location)).toEqual([`${appUrl}/`, `${appUrl}/`]);
    expect(await countUsers()).toBe(2);
  });
});

describe('names', () => {
  const verified = { email: 'mail.name@other.example', email_verified: true };
  const long = 'a'.repeat(40);
  test.each<[string, Omit<TestPerson, 'sub'>, string, string]>([
    ['the username', { preferred_username: 'Anna.B', ...verified }, 'anna.b', 'anna.b'],
    ['a username that is an address', { preferred_username: 'bo.li@x.example' }, 'bo.li', 'bo.li'],
    ['accents and spaces', { preferred_username: 'Zoë Müller' }, 'zoe-muller', 'zoe-muller'],
    ['one that is too long', { preferred_username: long }, 'a'.repeat(32), 'a'.repeat(32)],
    ['one that is too short', { preferred_username: 'al', ...verified }, 'mail.name', 'mail.name'],
    ['only an address', verified, 'mail.name', 'mail.name'],
    ['an address that isn’t verified', { email: 'secret@other.example' }, 'user', 'user'],
    ['only a name', { name: ' Anna Berg ' }, 'anna-berg', 'Anna Berg'],
    ['another script', { preferred_username: '安娜', name: '安娜' }, 'user', '安娜'],
    [
      'a name that is too long',
      { preferred_username: 'anna', name: 'b'.repeat(51) },
      'anna',
      'anna',
    ],
    ['a name with a line break', { preferred_username: 'anna', name: 'An\nna' }, 'anna', 'anna'],
    ['an empty name', { preferred_username: 'anna', name: ' ' }, 'anna', 'anna'],
  ])('from %s', async (_, person, username, displayName) => {
    const { client, signIn } = await startWithAdmin();
    await signIn({ sub: 'someone', ...person });
    expect((await client.getMe()).json()).toMatchObject({ username, displayName });
  });

  test('a username that is taken gets a number, and still fits', async () => {
    const { client, signIn } = await startWithAdmin();
    const usernames: string[] = [];
    for (const [index, preferred_username] of ['anna', 'Anna', 'anna', long, long].entries()) {
      await signIn({ sub: String(index), preferred_username });
      usernames.push((await client.getMe()).json<{ username: string }>().username);
    }
    expect(usernames).toEqual(['anna', 'anna2', 'anna3', 'a'.repeat(32), `${'a'.repeat(31)}2`]);
  });
});

describe('the protocol', () => {
  test('the app asks for a code with PKCE, and keeps its secrets to itself', async () => {
    const { client, leave } = await startWithProvider();
    const address = new URL(await leave());
    expect(address.origin).toBe('https://provider.test');
    expect(Object.fromEntries(address.searchParams)).toEqual({
      client_id: 'cleffolio',
      redirect_uri: `${appUrl}/api/v1/auth/provider/callback`,
      response_type: 'code',
      scope: 'openid profile email',
      state: expect.stringMatching(/.{40,}/) as string,
      nonce: expect.stringMatching(/.{40,}/) as string,
      code_challenge: expect.stringMatching(/.{40,}/) as string,
      code_challenge_method: 'S256',
    });
    const remembered = Buffer.from(client.startedValue() ?? '', 'base64url').toString();
    const { codeVerifier } = JSON.parse(remembered) as { codeVerifier: string };
    expect(address.href).not.toContain(codeVerifier);
  });

  test.each([[['client_secret_post']], [['client_secret_basic']], [undefined]])(
    'a provider that takes the secret by %s works',
    async (authMethods) => {
      const { client, signIn } = await startWithProvider(authMethods && { authMethods });
      await signIn(anna);
      expect((await client.getMe()).statusCode).toBe(200);
    },
  );

  test.each<[string, Faults]>([
    ['another state', { callback: { state: 'other' } }],
    ['another code', { callback: { code: 'other' } }],
    ['another nonce', { idToken: { nonce: 'other' } }],
    ['no nonce', { idToken: { nonce: undefined } }],
    ['another issuer', { idToken: { iss: 'https://other.test' } }],
    ['another issuer in the address', { callback: { iss: 'https://other.test' } }],
    ['another audience', { idToken: { aud: 'other' } }],
    ['another signature', { wrongKey: true }],
    ['a token that has expired', { idToken: { exp: 1 } }],
  ])('%s is refused', async (_, faults) => {
    const { client, database, signIn, log } = await startWithProvider();
    const response = await signIn(anna, faults);
    expect(response.headers.location).toBe(withProblem('provider_failed'));
    expect(cookieOf(response)).toBeUndefined();
    expect((await client.getMe()).statusCode).toBe(401);
    expect(await database.users.any()).toBe(false);
    expect(log.join('')).toContain('Signing in through the provider failed');
  });

  test('a code verifier that doesn’t match is refused', async () => {
    const { client, provider, leave, comeBack } = await startWithProvider();
    const back = provider.approve(await leave(), anna);
    const value = JSON.parse(
      Buffer.from(client.startedValue() ?? '', 'base64url').toString(),
    ) as object;
    const changed = JSON.stringify({ ...value, codeVerifier: 'x'.repeat(43) });
    client.useStartedValue(Buffer.from(changed).toString('base64url'));
    expect((await comeBack(back)).headers.location).toBe(withProblem('provider_failed'));
  });

  test('an answer works once, and only in the browser that asked', async () => {
    const { client, database, provider, leave, comeBack } = await startWithProvider();
    const back = provider.approve(await leave(), anna);
    const value = client.startedValue();
    for (const other of [undefined, 'made-up', Buffer.from('{}').toString('base64url')]) {
      client.useStartedValue(other);
      expect((await comeBack(back)).headers.location).toBe(withProblem('provider_expired'));
    }
    expect(await database.users.any()).toBe(false);

    client.useStartedValue(value);
    expect((await comeBack(back)).headers.location).toBe(`${appUrl}/`);
    expect(client.startedValue()).toBeUndefined();
    client.useStartedValue(value);
    expect((await comeBack(back)).headers.location).toBe(withProblem('provider_failed'));
  });
});

describe('going back to the app', () => {
  const query = (returnTo: string) => `keepSignedIn=true&returnTo=${encodeURIComponent(returnTo)}`;

  test('leads to the page they asked for, also after cancelling', async () => {
    const { provider, leave, comeBack, signIn } = await startWithProvider();
    const page = '/practice?month=2026-12';
    const cancelled = await comeBack(provider.refuse(await leave(query(page))));
    expect(cancelled.headers.location).toBe(withProblem('provider_cancelled', page));
    const failed = await comeBack(provider.refuse(await leave(query(page)), 'server_error'));
    expect(failed.headers.location).toBe(withProblem('provider_failed', page));
    expect((await signIn(anna, {}, query(page))).headers.location).toBe(`${appUrl}${page}`);
  });

  const elsewhere = [
    'https://evil.example/',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    '/\t/evil.example',
    'javascript:alert(1)',
    `${appUrl}.evil.example/`,
    'https://cleffolio.test@evil.example/',
  ];

  test('never leads to another site, even if the cookie was changed', async () => {
    const { client, signIn, provider, leave, comeBack } = await startWithProvider();
    for (const address of elsewhere) {
      expect((await signIn(anna, {}, query(address))).headers.location).toBe(`${appUrl}/`);
    }
    const back = provider.approve(await leave(), anna);
    const value = JSON.parse(
      Buffer.from(client.startedValue() ?? '', 'base64url').toString(),
    ) as object;
    const changed = JSON.stringify({ ...value, returnTo: 'https://evil.example/' });
    client.useStartedValue(Buffer.from(changed).toString('base64url'));
    expect((await comeBack(back)).headers.location).toBe(`${appUrl}/`);
  });

  test.each([
    ['/books#top', '/books#top'],
    ['/search?q=a%20b', '/search?q=a%20b'],
    ['/..//evil.example', '//evil.example'],
    ['/api/v1/auth/provider?keepSignedIn=true', '/'],
    ['//api', '/'],
    [`/${'a'.repeat(2000)}`, '/'],
    ['http://[', '/'],
  ])('%s leads to %s of the app', (address, page) => {
    expect(pageOfApp(address, appUrl)).toBe(`${appUrl}${page}`);
  });

  test('a provider that is down has its own message, and works once it is back', async () => {
    const { client, fetched, leave, signIn } = await startWithProvider();
    fetched.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect(await leave(query('/books'))).toBe(withProblem('provider_unreachable', '/books'));
    await signIn(anna);
    expect((await client.getMe()).statusCode).toBe(200);
  });
});

describe('the cookies', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  test('“Keep me signed in” works as it does with a password', async () => {
    const { client, signIn } = await startWithProvider();
    const start = Date.now();
    expect(cookieOf(await signIn(anna))).toMatchObject({
      maxAge: (30 * day) / 1000,
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
    });
    vi.setSystemTime(start + 29 * day);
    expect((await client.getMe()).statusCode).toBe(200);
    vi.setSystemTime(start + 58 * day);
    expect((await client.getMe()).statusCode).toBe(200);

    const short = Date.now();
    const cookie = cookieOf(await signIn(anna, {}, 'keepSignedIn=false'));
    expect(cookie).toBeDefined();
    expect(cookie).not.toHaveProperty('maxAge');
    vi.setSystemTime(short + 12 * 60 * minute - 1000);
    expect((await client.getMe()).statusCode).toBe(200);
    vi.setSystemTime(short + 12 * 60 * minute);
    expect((await client.getMe()).statusCode).toBe(401);
  });

  test('the one for the way to the provider is short-lived and out of reach of pages', async () => {
    const { client } = await startWithProvider();
    const response = await client.get('/api/v1/auth/provider?keepSignedIn=true');
    expect(response.cookies.find(({ name }) => name === startedCookie)).toMatchObject({
      maxAge: 600,
      path: '/api/v1/auth/provider',
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
    });
  });
});

test('nothing secret or personal is logged, whether it works or not', async () => {
  const { provider, signIn, leave, comeBack, fetched, log } = await startWithAdmin();
  const page = 'keepSignedIn=true&returnTo=/private-page';
  await signIn(anna, {}, page);
  await signIn({ ...ben, email: 'admin@example.com' }, {}, page);
  const faults: Faults[] = [
    { wrongKey: true },
    { idToken: { aud: 'other' } },
    { callback: { state: 'other' } },
    { callback: { code: 'other' } },
  ];
  for (const fault of faults) await signIn(anna, fault, page);
  await comeBack(provider.refuse(await leave(page), 'private-error'));
  await comeBack('/api/v1/auth/provider/callback?code=private-code&email=private@example.com');
  fetched.mockRejectedValueOnce(new TypeError('fetch failed: private'));
  await signIn(anna, {}, page);

  const text = log.join('');
  expect(text).toContain('/api/v1/auth/provider/callback');
  expect(text).not.toMatch(/private|a secret/i);
  expect(provider.sent.length).toBeGreaterThan(20);
  // Short names, such as "Ben", could be part of something harmless.
  for (const value of provider.sent.filter(({ length }) => length > 4)) {
    expect(text).not.toContain(value);
  }
  expect(text).not.toMatch(/anna|admin@/i);
});
