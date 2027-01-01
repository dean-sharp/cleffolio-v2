import {
  changeEmail,
  changePassword,
  getCurrentUser,
  updateCurrentUser,
  type CurrentUser,
} from '@cleffolio/contracts';
import type { Database, Identity, User } from '@cleffolio/db';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  hashPassword,
  hasExpiredPassword,
  temporaryPasswordExpiredBody,
  verifyPassword,
} from './passwords.ts';
import { signedInUser, unauthenticatedBody, type Sessions } from './sessions.ts';
import { tooManyAttemptsBody, type SignInLimits } from './sign-in-limits.ts';

const wrongPasswordBody = {
  code: 'wrong_password',
  message: 'The current password is wrong',
} as const;
const providerAccountBody = {
  code: 'provider_account',
  message: 'This account signs in through the provider',
} as const;

export const signInMethodsOf = (
  { passwordHash }: User,
  identities: Identity[],
): CurrentUser['signInMethods'] => [
  ...(passwordHash === null ? [] : (['password'] as const)),
  ...(identities.length === 0 ? [] : (['provider'] as const)),
];

/** What a user sees about themselves. The response schemas leave out the rest, such as the hash. */
export async function toCurrentUser(database: Database, user: User): Promise<CurrentUser> {
  const identities = await database.identities.listForUser(user.id);
  return { ...user, signInMethods: signInMethodsOf(user, identities) };
}

export function addMeRoutes(
  app: FastifyInstance,
  { database, sessions, limits }: { database: Database; sessions: Sessions; limits: SignInLimits },
): void {
  const server = app.withTypeProvider<ZodTypeProvider>();

  /** Checks the password of the person who is signed in. A wrong one counts as a failed sign-in. */
  const checkPassword = (request: FastifyRequest, currentHash: string, currentPassword: string) =>
    limits.attempt(request.ip, signedInUser(request).username, () =>
      verifyPassword(currentPassword, currentHash),
    );

  server.route({
    ...getCurrentUser,
    onRequest: sessions.requireSession,
    handler: (request) => toCurrentUser(database, signedInUser(request)),
  });

  server.route({
    ...updateCurrentUser,
    onRequest: sessions.requireSignedIn,
    handler: async (request, reply) => {
      const { displayName, theme } = request.body;
      const updated = await database.users.update(signedInUser(request).id, {
        ...(displayName !== undefined && { displayName }),
        ...(theme !== undefined && { theme }),
      });
      if (updated.ok) return reply.send(await toCurrentUser(database, updated.user));
      // An admin deleted them after the session was checked.
      if (updated.error === 'not_found') return reply.code(401).send(unauthenticatedBody);
      throw new Error('The name or theme could not be changed');
    },
  });

  server.route({
    ...changeEmail,
    onRequest: sessions.requireSignedIn,
    handler: async (request, reply) => {
      const { id, passwordHash } = signedInUser(request);
      if (passwordHash === null) return reply.code(409).send(providerAccountBody);
      const { email, currentPassword } = request.body;
      const proof = await checkPassword(request, passwordHash, currentPassword);
      if (proof === 'too_many_attempts') return reply.code(429).send(tooManyAttemptsBody);
      if (proof === 'wrong') return reply.code(409).send(wrongPasswordBody);

      const updated = await database.users.update(id, { email });
      if (updated.ok) return reply.send(await toCurrentUser(database, updated.user));
      if (updated.error === 'email_taken') {
        return reply
          .code(409)
          .send({ code: 'email_taken', message: 'Another user has this email address' });
      }
      if (updated.error === 'not_found') return reply.code(401).send(unauthenticatedBody);
      throw new Error('The email address could not be changed');
    },
  });

  server.route({
    ...changePassword,
    onRequest: sessions.requireApproved,
    handler: async (request, reply) => {
      const user = signedInUser(request);
      if (user.passwordHash === null) return reply.code(409).send(providerAccountBody);
      const { currentPassword, newPassword } = request.body;
      const proof = await checkPassword(request, user.passwordHash, currentPassword);
      if (proof === 'too_many_attempts') return reply.code(429).send(tooManyAttemptsBody);
      if (proof === 'wrong') return reply.code(409).send(wrongPasswordBody);
      if (hasExpiredPassword(user)) return reply.code(409).send(temporaryPasswordExpiredBody);
      if (newPassword === currentPassword) {
        return reply.code(409).send({
          code: 'password_unchanged',
          message: 'The new password must be different from the current one',
        });
      }

      // This also clears the expiry of a temporary password.
      const updated = await database.users.replacePassword(
        user.id,
        user.passwordHash,
        await hashPassword(newPassword),
      );
      // Since it was checked, an admin reset it or another session changed it, so it is wrong now.
      if (!updated) return reply.code(409).send(wrongPasswordBody);
      await sessions.endOthers(request, user.id);
      return reply.send(await toCurrentUser(database, updated));
    },
  });
}
