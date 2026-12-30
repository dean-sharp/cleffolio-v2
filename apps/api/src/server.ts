import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { Database } from '@cleffolio/db';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import type { DestinationStream } from 'pino';
import { handleError } from './errors.ts';
import { createLogger, SafeLogController } from './logger.ts';
import { addSystemRoutes } from './system.ts';
import { addWebApp, defaultWebFolder } from './web-app.ts';

export interface ServerOptions {
  database: Database;
  dataFolder: string;
  trustedProxies?: string[];
  webFolder?: string;
  /** Where the log goes, instead of stdout. */
  logStream?: DestinationStream;
}

export async function buildServer({
  database,
  dataFolder,
  trustedProxies = [],
  webFolder = defaultWebFolder,
  logStream,
}: ServerOptions): Promise<FastifyInstance> {
  const loggerInstance: FastifyBaseLogger = createLogger(logStream);
  const server = Fastify({
    loggerInstance,
    logController: new SafeLogController(),
    trustProxy: trustedProxies.length > 0 && trustedProxies,
    // For a URL that can't be read, which never reaches the error handler.
    frameworkErrors: (error, request, reply) => {
      void handleError(error, request, reply);
    },
  });
  server.setValidatorCompiler(validatorCompiler);
  server.setSerializerCompiler(serializerCompiler);
  // Without this, Fastify's own error body doesn't match the route's schema, and a 400 becomes a 500.
  server.setErrorHandler(handleError);

  await server.register(swagger, {
    // The API's version, not the app's, so that a release doesn't change the generated client.
    openapi: { openapi: '3.1.0', info: { title: 'Cleffolio', version: '1' } },
    transform: jsonSchemaTransform,
  });
  await server.register(swaggerUi, { routePrefix: '/api/docs' });

  addSystemRoutes(server, { database, dataFolder });
  await addWebApp(server, webFolder);
  return server;
}
