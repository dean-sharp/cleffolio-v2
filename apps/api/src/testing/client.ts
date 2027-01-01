import { randomUUID } from 'node:crypto';
import type { Database, NewUser, User } from '@cleffolio/db';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { hashPassword } from '../passwords.ts';
import type { ServerOptions } from '../server.ts';
import { startedCookie } from '../provider-sign-in.ts';
import { hashToken, sessionCookie } from '../sessions.ts';
import { createTestServer, sameOrigin } from './server.ts';

/** The password of every user that `addUser` adds, unless they are given another. */
export const password = `${randomUUID()} Aa1`;

export const cookieOf = (response: LightMyRequestResponse) =>
  response.cookies.find(({ name }) => name === sessionCookie);

interface ClientOptions {
  /** Where the connection comes from. */
  address?: string;
  headers?: Record<string, string>;
}

/** Keeps the session cookie, as a browser does. */
export function createClient(
  server: FastifyInstance,
  { address = '127.0.0.1', headers = {} }: ClientOptions = {},
) {
  let token: string | undefined;
  /** The provider cookie, while someone is at the provider. */
  let startedValue: string | undefined;
  const send = async (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    payload?: object,
  ) => {
    const response = await server.inject({
      method,
      url,
      remoteAddress: address,
      headers: { ...sameOrigin, ...headers },
      ...(payload && { payload }),
      cookies: {
        ...(token !== undefined && { [sessionCookie]: token }),
        ...(startedValue !== undefined && { [startedCookie]: startedValue }),
      },
    });
    const cookie = cookieOf(response);
    if (cookie) token = cookie.value || undefined;
    const startedNow = response.cookies.find(({ name }) => name === startedCookie);
    if (startedNow) startedValue = startedNow.value || undefined;
    return response;
  };
  return {
    get: (url: string) => send('GET', url),
    post: (url: string, payload?: object) => send('POST', url, payload),
    patch: (url: string, payload: object) => send('PATCH', url, payload),
    delete: (url: string) => send('DELETE', url),
    signIn: (username: string, keepSignedIn = true, text = password) =>
      send('POST', '/api/v1/auth/sign-in', { username, password: text, keepSignedIn }),
    signOut: () => send('POST', '/api/v1/auth/sign-out'),
    getMe: () => send('GET', '/api/v1/me'),
    changePassword: (currentPassword: string, newPassword: string) =>
      send('POST', '/api/v1/me/password', { currentPassword, newPassword }),
    token: () => token ?? '',
    startedValue: () => startedValue,
    useStartedValue: (value: string | undefined) => {
      startedValue = value;
    },
    useToken: (value: string) => {
      token = value;
    },
  };
}

export async function addUser(database: Database, values: Partial<NewUser> = {}): Promise<User> {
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

/** Someone who signs in through a provider, and the token of a session they have. */
export async function addProviderUser(database: Database, values: Partial<NewUser> = {}) {
  const username = values.username ?? 'anna';
  const created = await database.users.create(
    { role: 'user', status: 'active', ...values, username, passwordHash: null },
    { issuer: 'https://id.example', subject: username },
  );
  if (!created.ok) throw new Error(created.error);
  const token = randomUUID();
  await database.sessions.create({
    tokenHash: hashToken(token),
    userId: created.user.id,
    staysSignedIn: true,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60_000).toISOString(),
  });
  return { id: created.user.id, token };
}

export async function start(options?: Partial<ServerOptions>) {
  const testServer = await createTestServer(options);
  return { ...testServer, client: createClient(testServer.server) };
}
