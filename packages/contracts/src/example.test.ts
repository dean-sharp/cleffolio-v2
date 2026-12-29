import swagger from '@fastify/swagger';
import Fastify from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { expect, expectTypeOf, test } from 'vitest';
import { notFoundBody, type ErrorResponse, type InvalidRequest } from './errors.ts';
import { listExampleNotes, type ExampleNote } from './example.ts';

const mine = '11111111-1111-4111-8111-111111111111';
const someoneElses = '22222222-2222-4222-8222-222222222222';
const missing = '33333333-3333-4333-8333-333333333333';
const misworded = '44444444-4444-4444-8444-444444444444';

const note = {
  id: '55555555-5555-4555-8555-555555555555',
  title: 'Scales',
  createdAt: '2026-12-29T10:00:00.000Z',
};

const folders = new Map([
  [mine, { visible: true }],
  [someoneElses, { visible: false }],
]);
const findFolder = (id: string) => Promise.resolve(folders.get(id));

/** A server with the example route, to show what Fastify makes of the one definition. */
async function buildExampleServer() {
  const server = Fastify().withTypeProvider<ZodTypeProvider>();
  server.setValidatorCompiler(validatorCompiler);
  server.setSerializerCompiler(serializerCompiler);
  await server.register(swagger, {
    openapi: { openapi: '3.1.0', info: { title: 'Example', version: '1' } },
    transform: jsonSchemaTransform,
  });
  // Without this, Fastify's own error body doesn't match the route's schema, and a 400 becomes a 500.
  server.setErrorHandler((error, _request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      const body: InvalidRequest = {
        code: 'invalid_request',
        message: 'The request is not valid',
        issues: error.validation.map((issue) => ({
          in: error.validationContext ?? 'body',
          path: issue.instancePath,
          message: issue.message ?? 'Not valid',
        })),
      };
      return reply.code(400).send(body);
    }
    const body: ErrorResponse = { code: 'internal_error', message: 'Something went wrong' };
    return reply.code(500).send(body);
  });
  server.route({
    ...listExampleNotes,
    handler: async (request, reply) => {
      const { folderId } = request.params;
      expectTypeOf(folderId).toEqualTypeOf<string>();
      expectTypeOf(request.query).toEqualTypeOf<{
        limit: number;
        offset: number;
        sort: 'title' | 'createdAt';
        order: 'asc' | 'desc';
      }>();

      if (folderId === misworded) {
        // @ts-expect-error A 404 with its own wording doesn't compile.
        return reply.code(404).send({ code: 'not_found', message: 'Not your folder' });
      }
      const folder = await findFolder(folderId);
      if (!folder?.visible) return reply.code(404).send(notFoundBody);

      const withPrivateField = { ...note, ownerEmail: 'someone@example.com' };
      return reply.send({ items: [withPrivateField], total: request.query.limit });
    },
  });
  await server.ready();
  return server;
}

const urlFor = (folderId: string) => `/api/v1/example-folders/${folderId}/notes`;

test('the definition gives the TypeScript type', () => {
  expectTypeOf<ExampleNote>().toEqualTypeOf<{ id: string; title: string; createdAt: string }>();
});

test('a valid request reaches the handler converted, and only fields in the schema are sent', async () => {
  const server = await buildExampleServer();
  const response = await server.inject(`${urlFor(mine)}?limit=7`);

  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ items: [note], total: 7 });
});

test.each([
  { url: urlFor('not-an-id'), where: { in: 'params', path: '/folderId' } },
  { url: `${urlFor(mine)}?limit=0`, where: { in: 'querystring', path: '/limit' } },
  { url: `${urlFor(mine)}?sort=ownerEmail`, where: { in: 'querystring', path: '/sort' } },
])('$url is refused, naming the value that is wrong', async ({ url, where }) => {
  const server = await buildExampleServer();
  const response = await server.inject(url);

  expect(response.statusCode).toBe(400);
  expect(response.json()).toMatchObject({ code: 'invalid_request', issues: [where] });
});

test('not found and not allowed look identical', async () => {
  const server = await buildExampleServer();
  const [notFound, notAllowed] = await Promise.all(
    [missing, someoneElses].map(async (folderId) => {
      const { statusCode, headers, body } = await server.inject(urlFor(folderId));
      return { statusCode, headers: { ...headers, date: undefined }, body };
    }),
  );

  expect(notFound?.statusCode).toBe(404);
  expect(notFound?.body).toBe(JSON.stringify(notFoundBody));
  expect(notAllowed).toEqual(notFound);
});

test('a 404 with its own wording is never sent', async () => {
  const server = await buildExampleServer();
  const response = await server.inject(urlFor(misworded));

  expect(response.statusCode).toBe(500);
  expect(response.json()).toEqual({ code: 'internal_error', message: 'Something went wrong' });
});

test('the definition gives the OpenAPI document', async () => {
  const server = await buildExampleServer();
  const operation = server.swagger().paths?.['/api/v1/example-folders/{folderId}/notes']?.get;

  expect(operation).toMatchObject({
    operationId: 'listExampleNotes',
    parameters: expect.arrayContaining([
      expect.objectContaining({
        in: 'path',
        name: 'folderId',
        required: true,
        schema: expect.objectContaining({ type: 'string', format: 'uuid' }) as unknown,
      }),
      expect.objectContaining({
        in: 'query',
        name: 'limit',
        required: false,
        schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
      }),
      expect.objectContaining({
        in: 'query',
        name: 'sort',
        schema: { type: 'string', enum: ['title', 'createdAt'], default: 'title' },
      }),
    ]) as unknown,
  });
  expect(Object.keys(operation?.responses ?? {})).toEqual(['200', '400', '401', '404', '500']);
  expect(operation?.responses['200']).toMatchObject({
    content: {
      'application/json': {
        schema: {
          properties: {
            items: {
              items: { properties: { createdAt: { type: 'string', format: 'date-time' } } },
            },
          },
        },
      },
    },
  });
});
