import { randomUUID } from 'node:crypto';
import { getSignInOptions, setUp, signIn, signOut } from '@cleffolio/contracts';
import type { Database } from '@cleffolio/db';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { toCurrentUser } from './me.ts';
import {
  hashPassword,
  hasExpiredPassword,
  temporaryPasswordExpiredBody,
  verifyPassword,
} from './passwords.ts';
import type { Sessions } from './sessions.ts';
import { tooManyAttemptsBody, type SignInLimits } from './sign-in-limits.ts';

export async function addAuthRoutes(
  app: FastifyInstance,
  {
    database,
    sessions,
    limits,
    allowHttp,
    providerName,
  }: {
    database: Database;
    sessions: Sessions;
    limits: SignInLimits;
    allowHttp: boolean;
    providerName: string | undefined;
  },
): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();
  /** Checked when there is no real one, so that the answer takes as long and gives nothing away. */
  const nobodysHash = await hashPassword(randomUUID());

  server.route({
    ...getSignInOptions,
    handler: async () => ({
      needsSetup: !(await database.users.any()),
      requiresHttps: !allowHttp,
      provider: providerName === undefined ? null : { name: providerName },
    }),
  });

  server.route({
    ...setUp,
    handler: async (request, reply) => {
      const { username, email, password } = request.body;
      const refuse = () =>
        reply.code(409).send({ code: 'already_set_up', message: 'There is already a user' });

      // Only saves the work of hashing. `createFirst` is what stops a second one.
      if (await database.users.any()) return refuse();
      const passwordHash = await hashPassword(password);
      const created = await database.users.createFirst({ username, email, passwordHash });
      if (!created.ok) return refuse();

      await sessions.start(request, reply, created.user, true);
      return reply.code(201).send(await toCurrentUser(database, created.user));
    },
  });

  server.route({
    ...signIn,
    handler: async (request, reply) => {
      const { username, password, keepSignedIn } = request.body;
      const user = username === null ? undefined : await database.users.findByUsername(username);
      const outcome = await limits.attempt(request.ip, username, async () => {
        const isRight = await verifyPassword(password, user?.passwordHash ?? nobodysHash);
        return isRight && Boolean(user?.passwordHash) && user?.status !== 'disabled';
      });
      if (outcome === 'too_many_attempts') return reply.code(429).send(tooManyAttemptsBody);
      const refuse = () =>
        reply
          .code(401)
          .send({ code: 'wrong_credentials', message: 'The username or password is wrong' });
      if (!user || outcome === 'wrong') return refuse();
      if (hasExpiredPassword(user)) return reply.code(401).send(temporaryPasswordExpiredBody);

      if (!(await sessions.start(request, reply, user, keepSignedIn))) return refuse();
      return reply.send(await toCurrentUser(database, user));
    },
  });

  server.route({
    ...signOut,
    handler: async (request, reply) => {
      await sessions.end(request, reply);
      return reply.code(204).send(null);
    },
  });
}
