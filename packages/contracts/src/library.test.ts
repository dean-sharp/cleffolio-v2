import { Readable } from 'node:stream';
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
import * as editions from './editions.ts';
import { fieldProblemOf } from './fields.ts';
import * as files from './files.ts';
import * as managedLists from './managed-lists.ts';
import { musicalKey, timeSignature, type Edition, type Piece } from './music.ts';
import * as pieces from './pieces.ts';
import * as uploads from './uploads.ts';

interface Route {
  method: string;
  url: string;
  schema: { operationId: string; response: Record<number, unknown> };
}

const isRoute = (value: unknown): value is Route =>
  typeof value === 'object' && value !== null && 'url' in value;
const routes = [uploads, pieces, editions, files, managedLists].flatMap((file) =>
  Object.values<unknown>(file).filter(isRoute),
);

const ids = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
] as const;

const original: Edition = {
  id: ids[1],
  name: 'Original',
  format: 'pdf',
  kind: 'score',
  arranger: null,
  key: 'a-minor',
  timeSignature: { top: 3, bottom: 8 },
  difficultyLevel: { id: ids[0], name: 'Grade 5', retired: true },
  instruments: [{ id: ids[0], name: 'Piano', retired: false }],
  files: [{ id: ids[2], mimeType: 'application/pdf', size: 1234 }],
};
const furElise: Piece = {
  id: ids[0],
  title: 'Für Elise',
  description: null,
  composer: 'Ludwig van Beethoven',
  style: null,
  source: null,
  status: 'learning',
  tags: [{ id: ids[1], name: 'Evening' }],
  primaryEditionId: ids[1],
  editions: [original],
  createdAt: '2027-01-02T10:00:00.000Z',
  updatedAt: '2027-01-02T10:00:00.000Z',
};

async function buildServer() {
  const server = Fastify().withTypeProvider<ZodTypeProvider>();
  server.setValidatorCompiler(validatorCompiler);
  server.setSerializerCompiler(serializerCompiler);
  await server.register(swagger, {
    openapi: { openapi: '3.1.0', info: { title: 'Library', version: '1' } },
    transform: jsonSchemaTransform,
  });
  return server;
}

/** The codes a route can send with a status. */
function codes(schema: unknown): string {
  if (!(schema instanceof z.ZodType)) return 'none';
  const { anyOf, oneOf, properties } = z.toJSONSchema(schema);
  const options = anyOf ?? oneOf ?? [{ properties }];
  return options
    .map((option) => {
      const code = (option as { properties?: { code?: { const?: string } } }).properties?.code;
      return code?.const ?? 'none';
    })
    .join(' ');
}

// Written out, so that a code can't disappear without this failing.
const signedIn = { 401: 'unauthenticated', 500: 'internal_error' };
const read = { ...signedIn, 403: 'account_pending password_change_required' };
const readOne = { ...read, 400: 'invalid_request', 404: 'not_found' };
const change = {
  ...signedIn,
  400: 'invalid_request',
  403: 'csrf_failed account_pending password_change_required',
  413: 'body_too_large',
  415: 'unsupported_media_type',
};
const changeOne = { ...change, 404: 'not_found' };
const newEdition = 'upload_not_found not_all_images too_many_pages item_retired item_not_found';
const file = { ...readOne, 416: 'range_not_satisfiable' };
const expected: [name: string, success: number[], errors: object][] = [
  [
    'POST /api/v1/uploads',
    [201],
    {
      ...change,
      413: 'body_too_large file_too_large',
      415: 'unsupported_media_type unsupported_file_type',
      422: 'password_protected unreadable_file',
    },
  ],
  ['DELETE /api/v1/uploads/:uploadId', [204], changeOne],
  ['POST /api/v1/pieces', [201], { ...change, 409: newEdition }],
  ['GET /api/v1/pieces', [200], { ...read, 400: 'invalid_request' }],
  ['GET /api/v1/pieces/:pieceId', [200], readOne],
  ['PATCH /api/v1/pieces/:pieceId', [200], { ...changeOne, 409: 'edition_not_found' }],
  ['DELETE /api/v1/pieces/:pieceId', [204], changeOne],
  ['POST /api/v1/pieces/:pieceId/editions', [201], { ...changeOne, 409: newEdition }],
  [
    'PATCH /api/v1/editions/:editionId',
    [200],
    { ...changeOne, 409: 'item_retired item_not_found' },
  ],
  [
    'PUT /api/v1/editions/:editionId/files',
    [200],
    { ...changeOne, 409: 'upload_not_found different_format not_all_images too_many_pages' },
  ],
  ['DELETE /api/v1/editions/:editionId', [200], { ...changeOne, 409: 'last_edition' }],
  [
    'PUT /api/v1/editions/:editionId/pages',
    [200],
    {
      ...changeOne,
      409: 'not_an_image_edition pages_changed upload_not_found not_all_images too_many_pages',
    },
  ],
  ['GET /api/v1/files/:fileId', [200, 206], file],
  ['GET /api/v1/editions/:editionId/download', [200, 206], file],
  ['GET /api/v1/instruments', [200], read],
  ['GET /api/v1/difficulty-levels', [200], read],
  ['GET /api/v1/suggestions', [200], { ...read, 400: 'invalid_request' }],
];

test.each(expected)('%s lists everything it can send', (name, success, errors) => {
  const route = routes.find(({ method, url }) => `${method} ${url}` === name);
  const response = Object.entries(route?.schema.response ?? {});
  const isError = ([status]: [string, unknown]) => Number(status) >= 400;
  expect(response.filter((entry) => !isError(entry)).map(([status]) => Number(status))).toEqual(
    success,
  );
  expect(
    Object.fromEntries(response.filter(isError).map(([status, schema]) => [status, codes(schema)])),
  ).toEqual(errors);
});

test('every route is tested above, and is in the OpenAPI document under a name of its own', async () => {
  const server = await buildServer();
  for (const route of routes) server.route({ ...route, handler: () => null });
  await server.ready();

  expect(routes.map(({ method, url }) => `${method} ${url}`).sort()).toEqual(
    expected.map(([name]) => name).sort(),
  );
  const operations = Object.values(server.swagger().paths ?? {}).flatMap((path) =>
    Object.values(path as object).map(({ operationId }: { operationId: string }) => operationId),
  );
  expect(new Set(operations).size).toBe(routes.length);
});

test('no response has a place for a path on the server', () => {
  const names = new Set<string>();
  const collect = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    if ('properties' in value) Object.keys(value.properties as object).forEach((n) => names.add(n));
    Object.values(value).forEach(collect);
  };
  for (const { schema } of routes) {
    for (const [status, response] of Object.entries(schema.response)) {
      // The `path` in this one is the place in the request that is wrong.
      if (status !== '400' && response instanceof z.ZodType) collect(z.toJSONSchema(response));
    }
  }

  expect(names).toContain('mimeType');
  expect([...names].filter((name) => /path|folder|hash|url/i.test(name))).toEqual([]);
});

test('there are 15 major and 15 minor keys, and no others', () => {
  const ending = (mode: string) => musicalKey.options.filter((key) => key.endsWith(`-${mode}`));
  expect([ending('major').length, ending('minor').length]).toEqual([15, 15]);
  expect(new Set(musicalKey.options).size).toBe(30);
  for (const key of ['c-sharp-major', 'c-flat-major', 'a-sharp-minor', 'a-flat-minor']) {
    expect(musicalKey.safeParse(key).success, key).toBe(true);
  }
  // The last three would need more than seven sharps or flats, or aren't major or minor.
  for (const key of ['', 'C major', 'd-dorian', 'g-sharp-major', 'd-flat-minor', 'f-flat-major']) {
    expect(musicalKey.safeParse(key).success, key).toBe(false);
  }
});

test('a time signature has a top of 1 to 32, and a bottom that is a kind of note', () => {
  const accepts = (top: unknown, bottom: unknown) =>
    timeSignature.safeParse({ top, bottom }).success;
  const numbers = Array.from({ length: 70 }, (_, index) => index - 2);
  expect(numbers.filter((top) => accepts(top, 4))).toEqual(
    Array.from({ length: 32 }, (_, index) => index + 1),
  );
  expect(numbers.filter((bottom) => accepts(4, bottom))).toEqual([1, 2, 4, 8, 16, 32]);
  for (const other of [3.5, '4', null, undefined, NaN]) {
    expect([accepts(other, 4), accepts(4, other)], String(other)).toEqual([false, false]);
  }
});

describe('requests', () => {
  const { querystring: list } = pieces.listPieces.schema;
  const { body: create } = pieces.createPiece.schema;
  const { body: update } = editions.updateEdition.schema;
  const { body: arrange } = editions.arrangePages.schema;

  test('the list sorts by four things in either direction, newest first by default', () => {
    expect(list.parse({})).toEqual({ limit: 50, offset: 0, sort: 'createdAt', order: 'desc' });
    for (const sort of ['title', 'composer', 'createdAt', 'lastOpenedAt']) {
      for (const order of ['asc', 'desc']) {
        expect(list.parse({ sort, order })).toMatchObject({ sort, order });
      }
    }
    expect(list.safeParse({ sort: 'ownerId' }).success).toBe(false);
  });

  test('search text has a limit, and may be empty', () => {
    expect(list.parse({ search: ` ${'x'.repeat(200)} ` }).search).toBe('x'.repeat(200));
    const { error } = list.safeParse({ search: 'x'.repeat(201) });
    expect(error?.issues.map(fieldProblemOf)).toEqual([{ reason: 'too_long', limit: 200 }]);
    for (const search of ['', '  ', '\u200b', undefined]) {
      expect(list.parse({ search }).search).toBeUndefined();
    }
    // PostgreSQL can't take this character.
    expect(list.safeParse({ search: 'a\0b' }).success).toBe(false);
    expect(list.safeParse({ search: ['a', 'b'] }).success).toBe(false);
  });

  test('an upload needs a file, which text isn’t', () => {
    const { body } = uploads.uploadFile.schema;
    // What a multipart parser makes of a file is passed on as it is.
    const file = { filename: 'Für Elise.pdf', stream: Readable.from([]) };
    expect(body.parse({ file }).file).toBe(file);
    for (const wrong of [{}, { file: 'text' }, { file: null }, { file: { value: 'text' } }, null]) {
      expect(body.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    }
  });

  test('a piece needs only a title and an uploaded file', () => {
    const piece = { title: 'Für Elise', editions: [{ uploadIds: [ids[0]] }] };
    expect(create.parse(piece)).toEqual(piece);
    for (const wrong of [
      { ...piece, title: ' ' },
      { ...piece, editions: [] },
      { ...piece, editions: [{ uploadIds: [] }] },
      { ...piece, editions: [{ uploadIds: [ids[0], ids[0]] }] },
      { ...piece, editions: [{ uploadIds: ['../../etc/passwd'] }] },
    ]) {
      expect(create.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    }
  });

  test('a detail of an edition is cleared by sending it empty, not by leaving it out', () => {
    const empty = { arranger: '', key: '', timeSignature: null, difficultyLevelId: null };
    expect(update.parse({ ...empty, instrumentIds: [] })).toEqual({
      arranger: null,
      key: null,
      timeSignature: null,
      difficultyLevelId: null,
      instrumentIds: [],
    });
    expect(update.parse({})).toEqual({});
    expect(update.safeParse({ name: '' }).success).toBe(false);
    expect(update.safeParse({ instrumentIds: [ids[0], ids[0]] }).success).toBe(false);
  });

  test('pages can’t all be removed, be there twice, be both kept and removed, or be added but not listed', () => {
    expect(arrange.safeParse({ pages: [ids[1], ids[0]], removed: [ids[2]] }).success).toBe(true);
    expect(arrange.safeParse({ pages: [ids[0]] }).success).toBe(true);
    const all = { pages: [ids[1], ids[0]], added: [ids[1]], removed: [ids[2]] };
    expect(arrange.parse(all)).toEqual(all);
    for (const wrong of [
      { pages: [], removed: [ids[0]] },
      { pages: [ids[0], ids[0]] },
      { pages: [ids[0]], removed: [ids[0]] },
      { pages: [ids[0]], added: [ids[1]] },
      { pages: [ids[0]], added: [ids[1]], removed: [ids[1]] },
    ]) {
      expect(arrange.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    }
  });

  test('the longest lists of pages that fit in a request are checked quickly', () => {
    // 1 MB of IDs, which anyone who is signed in can send. Comparing each with each takes seconds.
    const many = Array.from({ length: 26_000 }, () => crypto.randomUUID());
    const pages = many.slice(0, 13_000);
    for (const request of [
      { pages, removed: many.slice(13_000) },
      { pages, added: pages.toReversed() },
    ]) {
      const start = performance.now();
      expect(arrange.safeParse(request).success).toBe(true);
      expect(performance.now() - start).toBeLessThan(1000);
    }
  });
});

describe('in a server', () => {
  test('a piece is sent with the user’s status and tags, and without what only the server uses', async () => {
    const server = await buildServer();
    const stored = original.files.map((file) => ({
      ...file,
      path: '/data/library/x.pdf',
      hash: 'x',
    }));
    server.route({
      ...pieces.getPiece,
      handler: () => ({
        ...furElise,
        ownerId: 'private',
        editions: [{ ...original, files: stored }],
      }),
    });
    const response = await server.inject(`/api/v1/pieces/${ids[0]}`);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(furElise);
  });

  test('a listed piece has its primary edition, without the files', async () => {
    const server = await buildServer();
    const item = { ...furElise, primaryEdition: original, lastOpenedAt: null };
    server.route({ ...pieces.listPieces, handler: () => ({ items: [item], total: 1 }) });
    const response = await server.inject('/api/v1/pieces?search=elise&sort=lastOpenedAt');

    expect(response.statusCode).toBe(200);
    const [sent] = response.json<{ items: Record<string, unknown>[] }>().items;
    expect(sent).toMatchObject({ title: 'Für Elise', status: 'learning', tags: furElise.tags });
    expect(sent?.primaryEdition).not.toHaveProperty('files');
    expect(sent).not.toHaveProperty('editions');
  });

  test('a file is sent as it is, with its own type', async () => {
    const server = await buildServer();
    const content = Buffer.from([0, 255, 128, 10]);
    server.route({
      ...files.getFile,
      handler: (request, reply) =>
        request.headers.range
          ? reply
              .code(206)
              .type('application/pdf')
              .send(Readable.from([content.subarray(0, 2)]))
          : reply.type('application/pdf').send(Readable.from([content])),
    });
    const url = `/api/v1/files/${ids[0]}`;
    const whole = await server.inject(url);
    const part = await server.inject({ url, headers: { range: 'bytes=0-1' } });

    expect([whole.statusCode, whole.headers['content-type']]).toEqual([200, 'application/pdf']);
    expect(whole.rawPayload).toEqual(content);
    expect([part.statusCode, part.rawPayload]).toEqual([206, content.subarray(0, 2)]);
  });
});
