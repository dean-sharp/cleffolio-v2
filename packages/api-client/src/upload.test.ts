import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { uploadFile, type Upload } from '@cleffolio/contracts';
import swagger from '@fastify/swagger';
import Fastify, { type FastifyRequest } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { expect, onTestFinished, test, vi } from 'vitest';
import { generateClient } from '../scripts/generator.ts';

/** The part of the generated client that is used here. */
interface Client {
  uploadFile: (body: { file: File }) => Promise<{ status: number; data: unknown }>;
}

// The client in `generated` only has the routes that the API has. This makes one from the contract
// itself, so that it is known to work before there is a handler.
test('the generated client can upload a file', { timeout: 30_000 }, async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'cleffolio-upload-'));
  const server = Fastify();
  onTestFinished(async () => {
    vi.unstubAllGlobals();
    await server.close();
    rmSync(folder, { recursive: true });
  });
  server.setValidatorCompiler(validatorCompiler);
  server.setSerializerCompiler(serializerCompiler);
  await server.register(swagger, {
    openapi: { openapi: '3.1.0', info: { title: 'Upload', version: '1' } },
    transform: jsonSchemaTransform,
  });

  let received: File | undefined;
  // Stands in for the multipart parser that the API will have.
  server.addContentTypeParser(
    'multipart/form-data',
    { parseAs: 'buffer' },
    async (request: FastifyRequest, body: Buffer<ArrayBuffer>) => {
      const headers = { 'Content-Type': request.headers['content-type'] ?? '' };
      const file = (await new Response(body, { headers }).formData()).get('file');
      if (!(file instanceof File)) return {};
      received = file;
      return { file: { filename: file.name } };
    },
  );
  const answer: Upload = {
    id: '11111111-1111-4111-8111-111111111111',
    fileName: 'Für Elise.pdf',
    format: 'pdf',
    size: 5,
    suggested: {
      title: 'Für Elise',
      composer: null,
      instruments: [],
      key: null,
      timeSignature: null,
    },
  };
  server.withTypeProvider<ZodTypeProvider>().route({
    ...uploadFile,
    handler: async (request, reply) =>
      reply.code(201).send({ ...answer, fileName: request.body.file.filename }),
  });
  const address = await server.listen({ port: 0, host: '127.0.0.1' });

  const openApiFile = path.join(folder, 'openapi.json');
  writeFileSync(openApiFile, JSON.stringify(server.swagger()));
  const clientFolder = path.join(folder, 'client');
  await generateClient(clientFolder, openApiFile);
  const client = (await import(pathToFileURL(path.join(clientFolder, 'index.ts')).href)) as Client;

  // The client's addresses have no host, because a browser adds its own.
  const { fetch } = globalThis;
  vi.stubGlobal('fetch', (url: string, options: RequestInit) => fetch(address + url, options));
  const content = new Uint8Array([0, 255, 128, 13, 10]);
  const response = await client.uploadFile({ file: new File([content], 'Für Elise.pdf') });

  expect(response).toMatchObject({ status: 201, data: answer });
  expect(received && new Uint8Array(await received.arrayBuffer())).toEqual(content);
});
