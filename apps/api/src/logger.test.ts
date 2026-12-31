import { DatabaseError } from '@cleffolio/db';
import type { FastifyInstance } from 'fastify';
import { expect, test } from 'vitest';
import { createLogger } from './logger.ts';
import { createTestServer, sameOrigin } from './testing/server.ts';

const uuid = '11111111-1111-4111-8111-111111111111';

/** One of each kind of text that must never be logged. */
const secrets = {
  title: 'Private Minuet in G',
  fileName: 'private-scan.pdf',
  email: 'private@example.com',
  password: 'Private-Passw0rd!',
  token: 'privateToken123',
};

function createTestLogger() {
  const lines: string[] = [];
  const logger = createLogger({ write: (line) => lines.push(line) });
  return { logger, lines, last: () => JSON.parse(lines.at(-1) ?? '') as Record<string, unknown> };
}

function expectNoSecrets(lines: string[]): void {
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) expect(line).not.toMatch(/private/i);
}

test('titles, file names, email addresses, passwords and tokens are not written', () => {
  const { logger, lines } = createTestLogger();

  logger.info(secrets, 'Fields');
  logger.info({ piece: { ...secrets, editions: [secrets] } }, 'Nested');
  logger.info({ anyOtherName: secrets.title, list: Object.values(secrets) }, 'Other names');
  logger.info({ map: new Map(Object.entries(secrets)), url: new URL('http://private') }, 'Objects');
  logger.info({ msg: secrets.title }, 'Fixed');
  logger.info({ msg: secrets.title });
  logger.child(secrets).info('Child');
  logger.child({ reqId: 'req-1' }).child({ piece: secrets }).info('Grandchild');
  logger.child({ reqId: secrets.title }).info('Not a request number');
  logger.child({}, { msgPrefix: secrets.title }).info('Prefix');
  const changed = logger.child({});
  changed.setBindings(secrets);
  changed.info('Changed');
  logger.info({ reqId: secrets.title, piece: { reqId: { title: secrets.title } } }, 'reqId');
  logger.info({ req: secrets, res: { statusCode: secrets.title } }, 'Not a request');
  for (const secret of Object.values(secrets)) logger.info('Filled in: %s', secret);

  expect(lines).toHaveLength(18);
  expectNoSecrets(lines);
});

test('IDs, numbers and times are written', () => {
  const { logger, last } = createTestLogger();
  const fields = { pieceId: uuid, fileIds: [uuid], size: 12, shared: false, tag: null };

  logger.child({ reqId: 'req-1' }).info({ ...fields, at: new Date(0) }, 'Added');

  expect(last()).toMatchObject({
    ...fields,
    at: '1970-01-01T00:00:00.000Z',
    reqId: 'req-1',
    msg: 'Added',
  });
});

test.each([null, undefined, 'text', 1])(
  '%s as a request, reply or error can be logged',
  (value) => {
    const { logger, last } = createTestLogger();
    logger.info({ req: value, res: value, err: value }, 'Still logged');
    expect(last()).toMatchObject({ msg: 'Still logged' });
  },
);

test('fields inside each other without end are cut off', () => {
  const { logger, lines } = createTestLogger();
  const loop: Record<string, unknown> = {};
  loop.loop = loop;
  logger.info(loop, 'Loop');
  expect(lines[0]).toContain('[redacted]');
});

test('an error is logged by type, code and place, without its message', () => {
  const { logger, lines, last } = createTestLogger();
  const cause = Object.assign(new RangeError(`"${secrets.title}" is too long`), {
    code: 'ERR_TOO_LONG',
    title: secrets.title,
  });
  const error = new Error(`Can't add ${secrets.title}\n    at ${secrets.fileName}`, { cause });

  logger.error({ err: error }, 'Failed');
  expect(last()).toMatchObject({
    msg: 'Failed',
    err: {
      type: 'Error',
      stack: expect.stringMatching(/^ {4}at .*logger\.test\.ts/) as unknown,
      cause: { type: 'RangeError', code: 'ERR_TOO_LONG' },
    },
  });

  logger.error(error);
  logger.error({ err: error });
  logger.error({ problem: error }, 'Under another name');
  logger.error({ err: secrets.title }, 'Text that was thrown');
  logger.error({ err: Object.assign(new Error('a'), { code: secrets.fileName }) }, 'Code');
  const reworded = new Error(secrets.title);
  reworded.message = 'Something else';
  logger.error({ err: reworded }, 'A message that no longer matches the stack');

  expect(lines).toHaveLength(7);
  expectNoSecrets(lines);
});

test('a database error keeps its message, which never quotes values', () => {
  const { logger, last } = createTestLogger();
  logger.error({ err: new DatabaseError('database is locked') }, 'Failed');
  expect(last()).toMatchObject({ err: { type: 'DatabaseError', message: 'database is locked' } });
});

function addRoutes(server: FastifyInstance): void {
  server.get('/api/v1/pieces/:pieceId/files/:name', () => ({}));
  server.post('/api/v1/failing', () => {
    throw new Error(`Can't save ${secrets.title}`);
  });
}

test('a request is logged as its route and IDs, without the query string', async () => {
  const { server, log } = await createTestServer();
  addRoutes(server);

  await server.inject(
    `/api/v1/pieces/${uuid}/files/${secrets.fileName}?search=${encodeURIComponent(secrets.title)}`,
  );

  const requests = log.map((line) => JSON.parse(line) as { req?: unknown });
  expect(requests).toContainEqual(
    expect.objectContaining({
      req: {
        method: 'GET',
        url: `/api/v1/pieces/${uuid}/files/:name`,
        remoteAddress: '127.0.0.1',
      },
    }),
  );
  expectNoSecrets(log);
});

test('a path that doesn’t exist, or can’t be read, is not logged', async () => {
  const { server, log } = await createTestServer();
  await server.inject(`/api/v1/${secrets.fileName}?email=${secrets.email}`);
  await server.inject(`/${secrets.fileName}`);
  await server.inject(`/api/${secrets.fileName}%zz`);
  expect(log.join('')).toContain('no such route');
  expectNoSecrets(log);
});

test('an error that quotes data is logged without it, and the caller isn’t told the cause', async () => {
  const { server, log } = await createTestServer();
  addRoutes(server);

  const response = await server.inject({
    method: 'POST',
    url: `/api/v1/failing?email=${secrets.email}`,
    headers: sameOrigin,
    payload: secrets,
  });

  expect(response.statusCode).toBe(500);
  expect(response.json()).toEqual({ code: 'internal_error', message: 'Something went wrong' });
  const failure = log.find((line) => line.includes('Request failed'));
  expect(failure).toContain('logger.test.ts');
  expectNoSecrets(log);
});

test('Fastify’s own messages don’t quote the URL or an error', async () => {
  const { server, log } = await createTestServer();
  server.get('/api/v1/broken/:name', {
    errorHandler: () => {
      throw new Error(secrets.title);
    },
    handler: () => {
      throw new Error(secrets.title);
    },
  });
  server.get('/api/v1/sent-twice/:name', (_request, reply) => {
    reply.raw.writeHead(200);
    reply.raw.end();
    void reply.send({});
  });
  server.get('/api/v1/headers-sent/:name', (_request, reply) => {
    reply.raw.writeHead(200);
    void reply.send({});
    reply.raw.end();
  });
  server.get('/api/v1/bad-header/:name', (_request, reply) => {
    void reply.header('x-title', `${secrets.title}\n`).send({});
  });

  for (const route of ['broken', 'sent-twice', 'headers-sent', 'bad-header']) {
    // Fastify gives up on some of these, which `inject` reports as an error. Only the log matters.
    await server
      .inject(`/api/v1/${route}/${secrets.fileName}?q=${secrets.token}`)
      .catch(() => undefined);
  }

  const messages = log.map((line) => (JSON.parse(line) as { msg: string }).msg);
  expect(messages).toContain('The error handler failed');
  expect(messages).toContain('The reply was already sent');
  expect(messages).toContain('The headers could not be sent');
  expectNoSecrets(log);
});
