import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { invalidRequest, bodyTooLarge, unsupportedMediaType } from '@cleffolio/contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { expect, test, vi } from 'vitest';
import { z } from 'zod';
import { createOpenApi, openApiFile } from './openapi.ts';
import { createFolder, createTestServer, sameOrigin } from './testing/server.ts';

test('/api/meta says which versions there are', async () => {
  const { server } = await createTestServer();
  const response = await server.inject('/api/meta');

  const { version } = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  ) as { version: string };
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ version, apiVersions: ['v1'], minimumMobileVersion: null });
});

test('the health checks pass, and leave nothing in the log or the data folder', async () => {
  const { server, log, dataFolder } = await createTestServer();
  log.length = 0;
  const files = readdirSync(dataFolder);

  const live = await server.inject('/api/health/live');
  expect([live.statusCode, live.json()]).toEqual([200, { status: 'live' }]);
  const ready = await server.inject('/api/health/ready');
  expect([ready.statusCode, ready.json()]).toEqual([200, { status: 'ready' }]);
  expect(log).toEqual([]);
  expect(readdirSync(dataFolder)).toEqual(files);
});

const notReady = (message: string) => ({ code: 'not_ready', message });

test('not ready when the database can’t be used, but still live', async () => {
  const { server, database, log } = await createTestServer();
  await database.close();

  const response = await server.inject('/api/health/ready');
  expect(response.statusCode).toBe(503);
  expect(response.json()).toEqual(notReady('The database is not responding'));
  expect(log.join('')).toContain('Not ready');
  expect((await server.inject('/api/health/live')).statusCode).toBe(200);
});

test('not ready when the database doesn’t answer', async () => {
  const { server, database } = await createTestServer();
  vi.spyOn(database.settings, 'get').mockReturnValue(new Promise(() => undefined));
  await server.ready();
  const response = await server.inject('/api/health/ready');

  expect(response.statusCode).toBe(503);
  expect(response.json()).toEqual(notReady('The database is not responding'));
});

test('not ready when the data folder can’t be written to', async () => {
  // Something that isn't a folder, because taking permissions away has no effect on root.
  const dataFolder = path.join(createFolder(), 'a-file');
  writeFileSync(dataFolder, '');
  const { server } = await createTestServer({ dataFolder });

  const response = await server.inject('/api/health/ready');
  expect(response.statusCode).toBe(503);
  expect(response.json()).toEqual(notReady('The data folder is not writable'));
});

test('Swagger UI is at /api/docs, and loads nothing from other sites', async () => {
  const { server } = await createTestServer();
  const page = await server.inject('/api/docs');
  expect(page.statusCode).toBe(200);
  expect(page.headers['content-type']).toContain('text/html');
  expect(page.body).toContain('swagger-ui');
  expect(page.body).not.toMatch(/(src|href)="(https?:)?\/\//);

  const document = await server.inject('/api/docs/json');
  expect(Object.keys(document.json<{ paths: object }>().paths)).toEqual([
    '/api/meta',
    '/api/health/live',
    '/api/health/ready',
    '/api/v1/auth/options',
    '/api/v1/auth/setup',
    '/api/v1/auth/sign-in',
    '/api/v1/auth/sign-out',
    '/api/v1/auth/provider',
    '/api/v1/auth/provider/callback',
    '/api/v1/me/provider/link',
    '/api/v1/me/provider/confirm',
    '/api/v1/me',
    '/api/v1/me/email',
    '/api/v1/me/password',
    '/api/v1/me/provider/unlink',
    '/api/v1/admin/users',
    '/api/v1/admin/users/{userId}',
    '/api/v1/admin/users/{userId}/approve',
    '/api/v1/admin/users/{userId}/decline',
    '/api/v1/admin/users/{userId}/disable',
    '/api/v1/admin/users/{userId}/enable',
    '/api/v1/admin/users/{userId}/reset-password',
  ]);
});

test('openapi.json is up to date. If not, run `pnpm generate`', async () => {
  expect(readFileSync(openApiFile, 'utf8')).toBe(await createOpenApi());
});

function addTestRoute(server: FastifyInstance): void {
  server.withTypeProvider<ZodTypeProvider>().route({
    method: 'POST',
    url: '/api/v1/test/:number',
    bodyLimit: 100,
    schema: {
      params: z.object({ number: z.coerce.number() }),
      body: z.object({ title: z.string() }),
      response: { 200: z.object({ title: z.string() }), 400: invalidRequest },
    },
    handler: (request) => ({ ...request.body, ownerEmail: 'someone@example.com' }),
  });
}
const json = { ...sameOrigin, 'content-type': 'application/json' };

test('requests and responses follow the route’s schemas', async () => {
  const { server } = await createTestServer();
  addTestRoute(server);
  const post = (url: string, payload: object) =>
    server.inject({ method: 'POST', url, headers: sameOrigin, payload });

  expect((await post('/api/v1/test/1', { title: 'Scales' })).json()).toEqual({ title: 'Scales' });
  for (const [response, where] of [
    [await post('/api/v1/test/1', {}), { in: 'body', path: '/title' }],
    [await post('/api/v1/test/a', { title: '' }), { in: 'params', path: '/number' }],
  ] as const) {
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'invalid_request', issues: [where] });
  }
});

test.each([
  { name: 'malformed JSON', headers: json, payload: '{"title":', status: 400 },
  { name: 'a large body', headers: json, payload: `"${'x'.repeat(100)}"`, status: 413 },
  {
    name: 'another format',
    headers: { ...sameOrigin, 'content-type': 'text/csv' },
    payload: 'a',
    status: 415,
  },
])('$name gets the agreed error', async ({ headers, payload, status }) => {
  const { server } = await createTestServer();
  addTestRoute(server);
  const url = '/api/v1/test/1';
  const response = await server.inject({ method: 'POST', url, headers, payload });

  const schema = { 400: invalidRequest, 413: bodyTooLarge, 415: unsupportedMediaType }[status];
  expect(response.statusCode).toBe(status);
  expect(schema?.safeParse(response.json()).error).toBeUndefined();
});

test('a URL that can’t be read gets the agreed error', async () => {
  const { server } = await createTestServer();
  const response = await server.inject('/api/%zz');

  expect(response.statusCode).toBe(400);
  expect(invalidRequest.safeParse(response.json()).error).toBeUndefined();
});

test.each([
  { trustedProxies: [], seen: '127.0.0.1' },
  { trustedProxies: ['10.0.0.1'], seen: '127.0.0.1' },
  { trustedProxies: ['127.0.0.0/8'], seen: '192.168.1.20' },
])('forwarded headers are believed only from $trustedProxies', async ({ trustedProxies, seen }) => {
  const { server } = await createTestServer({ trustedProxies });
  server.get('/api/v1/address', (request) => ({ ip: request.ip }));
  const headers = { 'x-forwarded-for': '192.168.1.20' };
  const response = await server.inject({ url: '/api/v1/address', headers });

  expect(response.json()).toEqual({ ip: seen });
});
