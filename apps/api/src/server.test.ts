import type { AddressInfo } from 'node:net';
import { expect, test } from 'vitest';
import { buildServer, startServer } from './server.ts';

test('an unknown path returns a JSON 404', async () => {
  const response = await buildServer().inject('/api/unknown');

  expect(response.statusCode).toBe(404);
  expect(response.json()).toMatchObject({ statusCode: 404 });
});

test('the server answers requests once started', async () => {
  const server = await startServer('127.0.0.1', 0);
  try {
    const { port } = server.server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${String(port)}/api/unknown`);
    expect(response.status).toBe(404);
  } finally {
    await server.close();
  }
});
