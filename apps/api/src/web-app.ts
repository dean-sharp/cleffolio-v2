import { existsSync } from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import { notFoundBody } from '@cleffolio/contracts';
import type { FastifyInstance } from 'fastify';

/** Where `pnpm build` puts the web app. */
export const defaultWebFolder = path.join(import.meta.dirname, '../public');

function isApiPath(url: string): boolean {
  const [pathname = ''] = url.split('?');
  // The router has already refused a path that can't be decoded.
  return /^\/api(\/|$)/.test(decodeURIComponent(pathname));
}

/**
 * Serves the built web app. Any path that isn't a file or the API's gets the app's page, which shows
 * the right screen for it, so a link still works after a refresh.
 */
export async function addWebApp(server: FastifyInstance, folder: string): Promise<void> {
  const isBuilt = existsSync(path.join(folder, 'index.html'));
  if (isBuilt) await server.register(fastifyStatic, { root: folder });
  else server.log.warn('The web app is not built, so only the API is served');

  server.setNotFoundHandler((request, reply) => {
    const isPage = request.method === 'GET' || request.method === 'HEAD';
    if (isBuilt && isPage && !isApiPath(request.url)) return reply.sendFile('index.html');
    return reply.code(404).send(notFoundBody);
  });
}
