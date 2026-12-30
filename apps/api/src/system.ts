import { setTimeout as delay } from 'node:timers/promises';
import { getLiveness, getMeta, getReadiness, type Meta } from '@cleffolio/contracts';
import type { Database } from '@cleffolio/db';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import packageJson from '../package.json' with { type: 'json' };
import { checkWritable } from './data-folder.ts';

const meta: Meta = {
  version: packageJson.version,
  apiVersions: ['v1'],
  // There is no mobile app yet.
  minimumMobileVersion: null,
};

/** A check that hangs, as on a network disk that is gone, has failed. */
const checkTimeout = 3_000;

async function orTimeout(check: Promise<unknown>): Promise<void> {
  const stop = new AbortController();
  const timeout = delay(checkTimeout, undefined, { signal: stop.signal }).then(() => {
    throw new Error('The check took too long');
  });
  try {
    await Promise.race([check, timeout]);
  } finally {
    stop.abort();
    timeout.catch(() => undefined);
  }
}

export function addSystemRoutes(
  app: FastifyInstance,
  { database, dataFolder }: { database: Database; dataFolder: string },
): void {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.route({ ...getMeta, handler: () => meta });

  // Docker asks for these all day, so only problems are logged.
  server.route({
    ...getLiveness,
    logLevel: 'warn',
    handler: () => ({ status: 'live' as const }),
  });

  server.route({
    ...getReadiness,
    logLevel: 'warn',
    // Migrations aren't checked here: the server doesn't start until they are done.
    handler: async (request, reply) => {
      const checks = [
        // Any query will do. This one reads a setting that needn't exist.
        { run: () => database.settings.get('ready'), message: 'The database is not responding' },
        { run: () => checkWritable(dataFolder), message: 'The data folder is not writable' },
      ];
      for (const { run, message } of checks) {
        try {
          await orTimeout(run());
        } catch (error) {
          request.log.error({ err: error }, 'Not ready');
          return reply.code(503).send({ code: 'not_ready', message });
        }
      }
      return reply.send({ status: 'ready' });
    },
  });
}
