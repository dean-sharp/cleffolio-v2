import cookie from '@fastify/cookie';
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
import { addAdminUserRoutes } from './admin-users.ts';
import { addAuthRoutes } from './auth.ts';
import type { ProviderConfig } from './config.ts';
import { refuseOtherSites } from './csrf.ts';
import { handleError, handleUnreadableRequest } from './errors.ts';
import { createLogger, SafeLogController } from './logger.ts';
import { addMeRoutes } from './me.ts';
import { addProviderRoutes } from './provider-sign-in.ts';
import { docsPolicy, setSecurityHeaders } from './security-headers.ts';
import { createSessions } from './sessions.ts';
import { createSignInLimits } from './sign-in-limits.ts';
import { addSystemRoutes } from './system.ts';
import { addWebApp, defaultWebFolder } from './web-app.ts';

export interface ServerOptions {
  database: Database;
  dataFolder: string;
  trustedProxies?: string[];
  allowHttp?: boolean;
  provider?: ProviderConfig | null;
  webFolder?: string;
  /** Where the log goes, instead of stdout. */
  logStream?: DestinationStream;
}

export async function buildServer({
  database,
  dataFolder,
  trustedProxies = [],
  allowHttp = false,
  provider = null,
  webFolder = defaultWebFolder,
  logStream,
}: ServerOptions): Promise<FastifyInstance> {
  const loggerInstance: FastifyBaseLogger = createLogger(logStream);
  const server = Fastify({
    loggerInstance,
    logController: new SafeLogController(),
    trustProxy: trustedProxies.length > 0 && trustedProxies,
    // For a URL that can't be read, which never reaches the hooks or the error handler.
    frameworkErrors: (error, request, reply) => {
      setSecurityHeaders(reply);
      void handleError(error, request, reply);
    },
    clientErrorHandler: handleUnreadableRequest,
  });
  server.setValidatorCompiler(validatorCompiler);
  server.setSerializerCompiler(serializerCompiler);
  // Without this, Fastify's own error body doesn't match the route's schema, and a 400 becomes a 500.
  server.setErrorHandler(handleError);

  // First, so that a request refused by a later hook gets them too.
  server.addHook('onRequest', (_request, reply, done) => {
    setSecurityHeaders(reply);
    done();
  });
  server.addHook('onRequest', refuseOtherSites);
  await server.register(cookie);
  server.decorateRequest('user', null);
  const sessions = createSessions(database, { allowHttp });
  const limits = createSignInLimits();

  await server.register(swagger, {
    // The API's version, not the app's, so that a release doesn't change the generated client.
    openapi: { openapi: '3.1.0', info: { title: 'Cleffolio', version: '1' } },
    transform: jsonSchemaTransform,
  });
  await server.register(swaggerUi, { routePrefix: '/api/docs', staticCSP: docsPolicy });

  addSystemRoutes(server, { database, dataFolder });
  await addAuthRoutes(server, {
    database,
    sessions,
    limits,
    allowHttp,
    providerName: provider?.name,
  });
  addProviderRoutes(server, { database, sessions, config: provider, allowHttp });
  addMeRoutes(server, { database, sessions, limits });
  addAdminUserRoutes(server, { database, sessions });
  await addWebApp(server, webFolder);
  return server;
}
