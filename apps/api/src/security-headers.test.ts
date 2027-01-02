import { once } from 'node:events';
import { connect, type AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { expect, test } from 'vitest';
import { createTestServer, createWebFolder, sameOrigin } from './testing/server.ts';

const appPolicy =
  "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

test.each([
  { name: 'a page', request: { url: '/' }, status: 200 },
  { name: 'a page’s file', request: { url: '/assets/app.js' }, status: 200 },
  { name: 'an answer from the API', request: { url: '/api/meta' }, status: 200 },
  { name: 'a path the API doesn’t have', request: { url: '/api/unknown' }, status: 404 },
  { name: 'a path beside the documentation', request: { url: '/api/docs-unknown' }, status: 404 },
  { name: 'a visitor who isn’t signed in', request: { url: '/api/v1/me' }, status: 401 },
  { name: 'a URL that can’t be read', request: { url: '/api/%zz' }, status: 400 },
  { name: 'an unexpected error', request: { url: '/api/v1/test-error' }, status: 500 },
  {
    name: 'a change from another site',
    request: {
      method: 'POST',
      url: '/api/v1/auth/sign-out',
      headers: { 'sec-fetch-site': 'cross-site' },
    },
    status: 403,
  },
  {
    name: 'a change that isn’t valid',
    request: { method: 'POST', url: '/api/v1/auth/sign-in', headers: sameOrigin },
    status: 400,
  },
] as const)('$name has the security headers', async ({ request, status }) => {
  // With plain HTTP allowed, when nothing may send the browser to HTTPS.
  const { server } = await createTestServer({ webFolder: createWebFolder(), allowHttp: true });
  server.get('/api/v1/test-error', () => {
    throw new Error('Unexpected');
  });
  const { statusCode, headers } = await server.inject(request);

  expect(statusCode).toBe(status);
  expect(headers).toMatchObject({
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'same-origin',
    'content-security-policy': appPolicy,
  });
  expect(headers).not.toHaveProperty('strict-transport-security');
});

test.each([
  {
    name: 'that isn’t valid HTTP',
    request: 'nonsense\r\n\r\n',
    status: '400 Bad Request',
    message: 'Client Error',
  },
  {
    name: 'with headers that are too large',
    request: `GET / HTTP/1.1\r\nHost: a\r\nX-Large: ${'x'.repeat(20_000)}\r\n\r\n`,
    status: '431 Request Header Fields Too Large',
    message: 'Exceeded maximum allowed HTTP header size',
  },
  {
    name: 'that never finishes',
    request: 'GET / HTTP/1.1\r\n',
    status: '408 Request Timeout',
    message: 'Client Timeout',
    // Node.js takes at least half a minute to notice, so the test says it instead.
    code: 'ERR_HTTP_REQUEST_TIMEOUT',
  },
])('a request $name has the security headers', async ({ request, status, message, code }) => {
  const { server } = await createTestServer();
  if (code) {
    server.server.once('connection', (socket) => {
      server.server.emit('clientError', Object.assign(new Error('Late'), { code }), socket);
    });
  }
  await server.listen({ host: '127.0.0.1', port: 0 });
  const socket = connect((server.server.address() as AddressInfo).port, '127.0.0.1');
  await once(socket, 'connect');
  socket.write(request);
  const [head = '', body = ''] = (await text(socket)).split('\r\n\r\n');

  const [statusLine, ...lines] = head.split('\r\n');
  expect(statusLine).toBe(`HTTP/1.1 ${status}`);
  expect(lines).toEqual(
    expect.arrayContaining([
      `content-length: ${String(body.length)}`,
      'x-content-type-options: nosniff',
      'referrer-policy: same-origin',
      `content-security-policy: ${appPolicy}`,
    ]),
  );
  expect(JSON.parse(body)).toMatchObject({ message, statusCode: Number(status.slice(0, 3)) });
});

test.each(['/api/docs', '/api/docs/static/swagger-ui.css', '/api/docs/json'])(
  '%s has the exceptions that Swagger UI needs, and no others',
  async (url) => {
    const { server } = await createTestServer();
    const { statusCode, headers } = await server.inject(url);

    expect(statusCode).toBe(200);
    expect(headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
    });
    const policy = String(headers['content-security-policy']).replace(/;$/, '').split('; ');
    expect(policy.slice(0, 5).join('; ')).toBe(appPolicy);
    expect(policy.slice(5)).toEqual([
      expect.stringMatching(/^style-src 'self' 'sha256-[\w+/]+='$/),
      "img-src 'self' data:",
    ]);
  },
);
