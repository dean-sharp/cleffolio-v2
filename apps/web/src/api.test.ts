import { getMeta } from '@cleffolio/api-client';
import { expect, test, vi } from 'vitest';
import { ask } from './api.ts';

async function statusWhen(answer: () => Promise<Response>) {
  const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(answer);
  try {
    return (await ask(getMeta)).status;
  } finally {
    fetched.mockRestore();
  }
}

test('an answer from the API is given as it is, including an error', async () => {
  expect(await statusWhen(() => Promise.resolve(Response.json({ version: '1' })))).toBe(200);
  const failed = { code: 'internal_error', message: 'Something went wrong' };
  expect(await statusWhen(() => Promise.resolve(Response.json(failed, { status: 500 })))).toBe(500);
});

test.each([
  ['no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['no answer in time', () => Promise.reject(new DOMException('Too slow', 'TimeoutError'))],
  [
    'an error page from a proxy',
    () => Promise.resolve(new Response('<h1>Bad Gateway</h1>', { status: 502 })),
  ],
  ['an empty error from a proxy', () => Promise.resolve(new Response('', { status: 500 }))],
])('%s means that the server can’t be reached', async (_, answer) => {
  expect(await statusWhen(answer)).toBe('unreachable');
});

test('any other error is not hidden', async () => {
  await expect(statusWhen(() => Promise.reject(new Error('A bug')))).rejects.toThrow('A bug');
});
