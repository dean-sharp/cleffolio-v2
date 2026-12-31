import { changePassword, getCurrentUser, type CurrentUser } from '@cleffolio/contracts';
import type { Database, User } from '@cleffolio/db';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  hashPassword,
  hasExpiredPassword,
  temporaryPasswordExpiredBody,
  verifyPassword,
} from './passwords.ts';
import { signedInUser, type Sessions } from './sessions.ts';
import { tooManyAttemptsBody, type SignInLimits } from './sign-in-limits.ts';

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
  { database, sessions, limits }: { database: Database; sessions: Sessions; limits: SignInLimits },
): void {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.route({
    ...getCurrentUser,
    onRequest: sessions.requireSession,
    handler: (request) => toCurrentUser(database, signedInUser(request)),
  });

  server.route({
    ...changePassword,
    onRequest: sessions.requireApproved,
    handler: async (request, reply) => {
      const user = signedInUser(request);
      const { currentPassword = '', newPassword } = request.body;
      const currentHash = user.passwordHash;
      if (currentHash === null) {
        return reply.code(409).send({
          code: 'sign_in_again',
          message: 'Sign in through your provider again to set a password',
        });
      }

      const outcome = await limits.attempt(request.ip, user.username, () =>
        verifyPassword(currentPassword, currentHash),
      );
      if (outcome === 'too_many_attempts') return reply.code(429).send(tooManyAttemptsBody);
      if (outcome === 'wrong') {
        return reply
          .code(409)
          .send({ code: 'wrong_password', message: 'The current password is wrong' });
      }
      if (hasExpiredPassword(user)) return reply.code(409).send(temporaryPasswordExpiredBody);
      if (newPassword === currentPassword) {
        return reply.code(409).send({
          code: 'password_unchanged',
          message: 'The new password must be different from the current one',
        });
      }

      // This also clears the expiry of a temporary password.
      const updated = await database.users.update(user.id, {
        passwordHash: await hashPassword(newPassword),
      });
      if (!updated.ok) throw new Error('The user could not be updated');
      await sessions.endOthers(request, user.id);
      return reply.send(await toCurrentUser(database, updated.user));
    },
  });
}
