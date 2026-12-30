import { notFoundBody } from '@cleffolio/contracts';
import { expect, test } from 'vitest';
import { createTestServer, createWebFolder } from './testing/server.ts';

const page = '<title>Cleffolio</title>';

test.each([
  '/',
  '/pieces/1?tab=details',
  '/apiary',
  '/no-such-file.js',
  '/assets',
  '//pieces',
  '/a%00b',
  `/${'a'.repeat(256)}`,
])('%s gets the web app', async (url) => {
  const { server } = await createTestServer({ webFolder: createWebFolder() });
  const response = await server.inject(url);

  expect(response.statusCode).toBe(200);
  expect(response.headers['content-type']).toContain('text/html');
  expect(response.body).toBe(page);
});

test('the web app’s files are served', async () => {
  const { server } = await createTestServer({ webFolder: createWebFolder() });
  const response = await server.inject('/assets/app.js');

  expect(response.body).toBe('export {};');
  expect(response.headers['content-type']).toContain('javascript');
});

test.each([
  '/api',
  '/api/',
  '/api/unknown',
  '/api/v1/unknown?a=b',
  '/%61pi/unknown',
  '//api/x',
  '//api//x',
])('%s gets a JSON 404, not the web app', async (url) => {
  const { server } = await createTestServer({ webFolder: createWebFolder() });
  const response = await server.inject(url);

  expect(response.statusCode).toBe(404);
  expect(response.json()).toEqual(notFoundBody);
});

test('sending something to a page gets a JSON 404', async () => {
  const { server } = await createTestServer({ webFolder: createWebFolder() });
  const response = await server.inject({ method: 'POST', url: '/pieces' });

  expect(response.statusCode).toBe(404);
  expect(response.json()).toEqual(notFoundBody);
});

test.each(['/../secret.txt', '/..%2fsecret.txt', '/assets/..%2f..%2fsecret.txt', '/.env'])(
  '%s never leaves the web app’s folder',
  async (url) => {
    const { server } = await createTestServer({ webFolder: createWebFolder() });
    const response = await server.inject(url);

    expect(response.body).toBe(page);
  },
);

test('without a built web app, the API still works', async () => {
  const { server, log } = await createTestServer();

  expect((await server.inject('/')).json()).toEqual(notFoundBody);
  expect((await server.inject('/api/health/live')).statusCode).toBe(200);
  expect(log.join('')).toContain('The web app is not built');
});
