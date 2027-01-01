import { cpSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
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

test('the browser tab and home-screen icons are served as themselves, not as the app’s page', async () => {
  // Vite copies this folder into the built app as it is.
  const source = path.join(import.meta.dirname, '../../web/public');
  const webFolder = createWebFolder();
  cpSync(source, webFolder, { recursive: true });
  const { server } = await createTestServer({ webFolder });
  const manifest = JSON.parse(readFileSync(path.join(source, 'manifest.webmanifest'), 'utf8')) as {
    icons: { src: string; type: string }[];
  };
  expect(manifest.icons).toHaveLength(3);

  const types = {
    '/favicon.ico': 'image/vnd.microsoft.icon',
    '/favicon-16.png': 'image/png',
    '/favicon-32.png': 'image/png',
    '/apple-touch-icon.png': 'image/png',
    '/manifest.webmanifest': 'application/manifest+json',
    ...Object.fromEntries(manifest.icons.map(({ src, type }) => [src, type])),
  };
  // Nothing in the folder is left out of this test.
  expect(Object.keys(types).sort()).toEqual(
    readdirSync(source)
      .map((file) => `/${file}`)
      .sort(),
  );
  for (const [url, type] of Object.entries(types)) {
    const response = await server.inject(url);
    expect(response.statusCode, url).toBe(200);
    expect(response.headers['content-type'], url).toContain(type);
    expect(response.rawPayload.equals(readFileSync(path.join(source, url))), url).toBe(true);
  }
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
