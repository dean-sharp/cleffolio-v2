import { getCurrentUser, type CurrentUser } from '@cleffolio/contracts';
import type { Database, User } from '@cleffolio/db';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { signedInUser, type Sessions } from './sessions.ts';

/** What a user sees about themselves. The response schemas leave out the rest, such as the hash. */
export async function toCurrentUser(database: Database, user: User): Promise<CurrentUser> {
  const identities = await database.identities.listForUser(user.id);
  return {
    ...user,
    signInMethods: [
      ...(user.passwordHash === null ? [] : (['password'] as const)),
      ...(identities.length === 0 ? [] : (['provider'] as const)),
    ],
  };
}

export function addMeRoutes(
  app: FastifyInstance,
  { database, sessions }: { database: Database; sessions: Sessions },
): void {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.route({
    ...getCurrentUser,
    onRequest: sessions.requireSession,
    handler: (request) => toCurrentUser(database, signedInUser(request)),
  });
}
