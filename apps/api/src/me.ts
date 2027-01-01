import {
  changeEmail,
  changePassword,
  getCurrentUser,
  unlinkProvider,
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
import type { ProviderTrips } from './provider-trips.ts';
import { signedInUser, unauthenticatedBody, type Sessions } from './sessions.ts';
import { tooManyAttemptsBody, type SignInLimits } from './sign-in-limits.ts';

export const wrongPasswordBody = {
  code: 'wrong_password',
  message: 'The current password is wrong',
} as const;
const signInAgainBody = {
  code: 'sign_in_again',
  message: 'Sign in through your provider again first',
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

/** Checks the password of the person who is signed in. A wrong one counts as a failed sign-in. */
export const checkCurrentPassword = (
  limits: SignInLimits,
  request: FastifyRequest,
  currentHash: string,
  currentPassword = '',
) =>
  limits.attempt(request.ip, signedInUser(request).username, () =>
    verifyPassword(currentPassword, currentHash),
  );

export function addMeRoutes(
  app: FastifyInstance,
  {
    database,
    sessions,
    limits,
    trips,
  }: { database: Database; sessions: Sessions; limits: SignInLimits; trips: ProviderTrips },
): void {
  const server = app.withTypeProvider<ZodTypeProvider>();

  /** By their password or, if they have none, by having signed in through the provider again. */
  async function proveIdentity(request: FastifyRequest, currentPassword: string | undefined) {
    const { passwordHash } = signedInUser(request);
    if (passwordHash !== null) {
      return checkCurrentPassword(limits, request, passwordHash, currentPassword);
    }
    return trips.isConfirmed(sessions.keyOf(request)) ? 'right' : 'sign_in_again';
  }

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
      const { email, currentPassword } = request.body;
      const proof = await proveIdentity(request, currentPassword);
      if (proof === 'too_many_attempts') return reply.code(429).send(tooManyAttemptsBody);
      if (proof === 'sign_in_again') return reply.code(409).send(signInAgainBody);
      if (proof === 'wrong') return reply.code(409).send(wrongPasswordBody);

      const updated = await database.users.update(signedInUser(request).id, { email });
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
      const { currentPassword, newPassword } = request.body;
      const proof = await proveIdentity(request, currentPassword);
      if (proof === 'too_many_attempts') return reply.code(429).send(tooManyAttemptsBody);
      if (proof === 'sign_in_again') return reply.code(409).send(signInAgainBody);
      if (proof === 'wrong') return reply.code(409).send(wrongPasswordBody);
      if (hasExpiredPassword(user)) return reply.code(409).send(temporaryPasswordExpiredBody);
      if (user.passwordHash !== null && newPassword === currentPassword) {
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
      // The same goes for having none.
      if (!updated) return reply.code(409).send(wrongPasswordBody);
      await sessions.endOthers(request, user.id);
      return reply.send(await toCurrentUser(database, updated));
    },
  });

  server.route({
    ...unlinkProvider,
    onRequest: sessions.requireSignedIn,
    handler: async (request, reply) => {
      const user = signedInUser(request);
      const identities = await database.identities.listForUser(user.id);
      if (identities.length === 0) {
        return reply
          .code(409)
          .send({ code: 'provider_not_linked', message: 'No provider is linked' });
      }
      // Nothing takes a password away again, so this can't change before the identity is gone.
      if (user.passwordHash === null) {
        return reply.code(409).send({
          code: 'last_sign_in_method',
          message: 'Set a password first, or there would be no way to sign in',
        });
      }
      const proof = await checkCurrentPassword(
        limits,
        request,
        user.passwordHash,
        request.body.currentPassword,
      );
      if (proof === 'too_many_attempts') return reply.code(429).send(tooManyAttemptsBody);
      if (proof === 'wrong') return reply.code(409).send(wrongPasswordBody);

      for (const { id } of identities) await database.identities.delete(id);
      return reply.send(await toCurrentUser(database, user));
    },
  });
}
