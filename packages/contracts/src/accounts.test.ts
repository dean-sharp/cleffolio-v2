import swagger from '@fastify/swagger';
import Fastify from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import * as adminUsers from './admin-users.ts';
import * as auth from './auth.ts';
import type { ErrorResponse } from './errors.ts';
import * as me from './me.ts';
import type { CurrentUser } from './users.ts';

interface Route {
  method: string;
  url: string;
  schema: { operationId: string; body?: z.ZodType; response: Record<number, z.ZodType> };
}

const isRoute = (value: unknown): value is Route =>
  typeof value === 'object' && value !== null && 'url' in value;
const routes = [auth, me, adminUsers].flatMap((file) =>
  Object.values<unknown>(file).filter(isRoute),
);

const anna: CurrentUser = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'anna',
  displayName: 'Anna',
  email: null,
  role: 'admin',
  status: 'active',
  signInMethods: ['password'],
  theme: 'device',
  mustChangePassword: false,
  passwordChangedAt: null,
};

async function buildServer() {
  const server = Fastify().withTypeProvider<ZodTypeProvider>();
  server.setValidatorCompiler(validatorCompiler);
  server.setSerializerCompiler(serializerCompiler);
  await server.register(swagger, {
    openapi: { openapi: '3.1.0', info: { title: 'Accounts', version: '1' } },
    transform: jsonSchemaTransform,
  });
  return server;
}

/** The codes a route can send with a status. */
function codes(schema: z.ZodType | undefined): string[] {
  const { anyOf, oneOf, properties } = schema ? z.toJSONSchema(schema) : {};
  const options = anyOf ?? oneOf ?? [{ properties }];
  return options.map((option) => {
    const code = (option as { properties?: { code?: { const?: string } } }).properties?.code;
    return code?.const ?? 'none';
  });
}

const errorsOf = ({ schema }: Route) =>
  Object.fromEntries(
    Object.entries(schema.response)
      .filter(([status]) => Number(status) >= 400)
      .map(([status, response]) => [status, codes(response).join(' ')]),
  );

// Written out, so that a code can't disappear without this failing.
const change = { 400: 'invalid_request', 413: 'body_too_large', 415: 'unsupported_media_type' };
const fault = { 500: 'internal_error' };
const signedIn = { 401: 'unauthenticated' };
const ready = { ...signedIn, 403: 'csrf_failed account_pending password_change_required' };
const admin = { ...change, ...ready, 404: 'not_found', ...fault };
test.each<[string, object]>([
  ['GET /api/v1/auth/options', fault],
  ['POST /api/v1/auth/setup', { ...change, 403: 'csrf_failed', 409: 'already_set_up', ...fault }],
  [
    'POST /api/v1/auth/sign-in',
    {
      ...change,
      401: 'wrong_credentials temporary_password_expired',
      403: 'csrf_failed',
      429: 'too_many_attempts',
      ...fault,
    },
  ],
  ['GET /api/v1/auth/provider', { 400: 'invalid_request', 404: 'not_found', ...fault }],
  ['GET /api/v1/auth/provider/callback', { 404: 'not_found', ...fault }],
  ['POST /api/v1/auth/sign-out', { ...change, 403: 'csrf_failed', ...fault }],
  ['GET /api/v1/me', { ...signedIn, ...fault }],
  ['PATCH /api/v1/me', { ...change, ...ready, ...fault }],
  [
    'POST /api/v1/me/email',
    {
      ...change,
      ...ready,
      409: 'wrong_password sign_in_again email_taken',
      429: 'too_many_attempts',
      ...fault,
    },
  ],
  [
    'POST /api/v1/me/password',
    {
      ...change,
      ...signedIn,
      // Not `password_change_required`, because this is how to change it.
      403: 'csrf_failed account_pending',
      409: 'wrong_password sign_in_again password_unchanged temporary_password_expired',
      429: 'too_many_attempts',
      ...fault,
    },
  ],
  [
    'POST /api/v1/me/provider/link',
    {
      ...change,
      ...ready,
      404: 'not_found',
      409: 'wrong_password provider_already_linked provider_unreachable',
      429: 'too_many_attempts',
      ...fault,
    },
  ],
  [
    'POST /api/v1/me/provider/confirm',
    {
      ...change,
      ...ready,
      404: 'not_found',
      409: 'provider_not_linked provider_unreachable',
      ...fault,
    },
  ],
  [
    'POST /api/v1/me/provider/unlink',
    {
      ...change,
      ...ready,
      409: 'wrong_password provider_not_linked last_sign_in_method',
      429: 'too_many_attempts',
      ...fault,
    },
  ],
  [
    'GET /api/v1/admin/users',
    {
      400: 'invalid_request',
      ...signedIn,
      403: 'account_pending password_change_required',
      404: 'not_found',
      ...fault,
    },
  ],
  ['POST /api/v1/admin/users', { ...admin, 409: 'username_taken email_taken' }],
  ['PATCH /api/v1/admin/users/:userId', { ...admin, 409: 'last_admin' }],
  ['POST /api/v1/admin/users/:userId/approve', { ...admin, 409: 'not_pending' }],
  ['POST /api/v1/admin/users/:userId/decline', { ...admin, 409: 'not_pending' }],
  ['POST /api/v1/admin/users/:userId/disable', { ...admin, 409: 'not_active last_admin' }],
  ['POST /api/v1/admin/users/:userId/enable', { ...admin, 409: 'not_disabled' }],
  ['POST /api/v1/admin/users/:userId/reset-password', { ...admin, 409: 'own_account' }],
  ['DELETE /api/v1/admin/users/:userId', { ...admin, 409: 'own_account last_admin' }],
])('%s lists every error it can send', (name, errors) => {
  const route = routes.find(({ method, url }) => `${method} ${url}` === name);
  expect(route && errorsOf(route)).toEqual(errors);
  expect(routes).toHaveLength(22);
});

test('no response has a place for a password, a hash or a token', () => {
  const names = new Set<string>();
  const collect = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    if ('properties' in value) Object.keys(value.properties as object).forEach((n) => names.add(n));
    Object.values(value).forEach(collect);
  };
  for (const { schema } of routes) {
    for (const response of Object.values(schema.response)) collect(z.toJSONSchema(response));
  }

  expect(names).toContain('username');
  expect([...names].filter((name) => /password|hash|token|secret|session/i.test(name))).toEqual([
    // About the password, not the password.
    'mustChangePassword',
    'passwordChangedAt',
  ]);
});

describe('in a server', () => {
  test('a user’s private columns are left out of the response', async () => {
    const server = await buildServer();
    server.route({
      ...me.getCurrentUser,
      handler: () => ({ ...anna, passwordHash: 'secret', temporaryPasswordExpiresAt: 'x' }),
    });
    const response = await server.inject('/api/v1/me');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(anna);
  });

  test('each of several codes with one status can be sent', async () => {
    const server = await buildServer();
    const bodies = [
      { code: 'last_admin', message: 'They are the only admin' },
      { code: 'own_account', message: 'You can’t delete your own account' },
    ] as const satisfies ErrorResponse[];
    let next = 0;
    server.route({
      ...adminUsers.deleteUser,
      handler: async (_, reply) => reply.code(409).send(bodies[next++] ?? bodies[0]),
    });
    for (const body of bodies) {
      const response = await server.inject({
        method: 'DELETE',
        url: `/api/v1/admin/users/${anna.id}`,
      });
      expect({ status: response.statusCode, body: response.json<unknown>() }).toEqual({
        status: 409,
        body,
      });
    }
  });

  test('a response with nothing in it is a 204 with no body', async () => {
    const server = await buildServer();
    server.route({ ...auth.signOut, handler: async (_, reply) => reply.code(204).send(null) });
    const response = await server.inject({ method: 'POST', url: '/api/v1/auth/sign-out' });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
  });

  test('every route is in the OpenAPI document, under a name of its own', async () => {
    const server = await buildServer();
    for (const route of routes) server.route({ ...route, handler: () => null });
    await server.ready();

    const operations = Object.values(server.swagger().paths ?? {}).flatMap((path) =>
      Object.values(path as object).map(({ operationId }: { operationId: string }) => operationId),
    );
    expect(new Set(operations).size).toBe(routes.length);
    expect(server.swagger().paths?.['/api/v1/auth/setup']?.post).toMatchObject({
      requestBody: {
        content: {
          'application/json': {
            schema: {
              required: ['username', 'password'],
              properties: { password: { type: 'string', minLength: 12, maxLength: 128 } },
            },
          },
        },
      },
    });
  });
});

describe('requests', () => {
  const { body: setUp } = auth.setUp.schema;
  const { body: changeEmail } = me.changeEmail.schema;

  test('setting up needs a username and a good password, and may have an email', () => {
    const filledIn = { username: ' Anna ', email: '', password: ' Maple violin 42 ' };
    expect(setUp.parse(filledIn)).toEqual({ ...filledIn, username: 'anna', email: null });
    const { error } = setUp.safeParse({ username: 'anna', password: 'private-word' });
    expect(error?.issues).toMatchObject([{ path: ['password'] }, { path: ['password'] }]);
    // The issues are sent back to the caller, and can be logged.
    expect(JSON.stringify(error?.issues)).not.toContain('private-word');
  });

  test('signing in takes a password that breaks the rule, so that it is simply wrong', () => {
    const attempt = { username: 'anna', password: 'short', keepSignedIn: false };
    expect(auth.signIn.schema.body.parse(attempt)).toEqual(attempt);
  });

  test('signing in with a username that nobody can have is not refused as a bad request', async () => {
    const server = await buildServer();
    const received: (string | null)[] = [];
    server.route({
      ...auth.signIn,
      handler: async (request, reply) => {
        received.push(request.body.username);
        return reply.code(401).send({ code: 'wrong_credentials', message: 'Wrong details' });
      },
    });
    const send = async (username: string) => {
      const payload = { username, password: 'x', keepSignedIn: true };
      return (await server.inject({ method: 'POST', url: auth.signIn.url, payload })).statusCode;
    };

    for (const username of [' Anna ', 'ab', '', 'anna@example.com', 'an\0na', 'a'.repeat(9999)]) {
      expect(await send(username)).toBe(401);
    }
    expect(received).toEqual(['anna', null, null, null, null, null]);
    // This isn't a name at all.
    const notText = { username: 1, password: 'x', keepSignedIn: true };
    expect(auth.signIn.schema.body.safeParse(notText).success).toBe(false);
    expect(server.swagger().paths?.[auth.signIn.url]?.post).toMatchObject({
      requestBody: {
        content: {
          'application/json': { schema: { properties: { username: { type: 'string' } } } },
        },
      },
    });
  });

  test('an email is removed by sending it empty, not by leaving it out', () => {
    expect(changeEmail.parse({ email: '' })).toEqual({ email: null });
    expect(changeEmail.parse({ email: null })).toEqual({ email: null });
    expect(changeEmail.parse({ email: 'anna@example.com', currentPassword: 'x' })).toEqual({
      email: 'anna@example.com',
      currentPassword: 'x',
    });
    expect(changeEmail.safeParse({ currentPassword: 'x' }).success).toBe(false);
  });

  test('a display name can’t be removed', () => {
    const { body } = me.updateCurrentUser.schema;
    expect(body.parse({ displayName: ' Anna B ' })).toEqual({ displayName: 'Anna B' });
    expect(body.safeParse({ displayName: ' ' }).success).toBe(false);
    expect(body.safeParse({ theme: 'sepia' }).success).toBe(false);
  });
});
