import {
  approveUser,
  changeUserRole,
  createUser,
  declineUser,
  deleteUser,
  disableUser,
  enableUser,
  listUsers,
  notFoundBody,
  resetUserPassword,
  type AdminUser,
} from '@cleffolio/contracts';
import type { Database, User } from '@cleffolio/db';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { signInMethodsOf } from './me.ts';
import { hashPassword } from './passwords.ts';
import { signedInUser, type Sessions } from './sessions.ts';

const temporaryPasswordLifetime = 7 * 24 * 60 * 60_000;

const lastAdminBody = {
  code: 'last_admin',
  message: 'This is the last active admin',
} as const;
const notPendingBody = {
  code: 'not_pending',
  message: 'This user is not waiting for approval',
} as const;

const temporaryPassword = async (password: string) => ({
  passwordHash: await hashPassword(password),
  mustChangePassword: true,
  temporaryPasswordExpiresAt: new Date(Date.now() + temporaryPasswordLifetime).toISOString(),
});

export function addAdminUserRoutes(
  app: FastifyInstance,
  { database, sessions }: { database: Database; sessions: Sessions },
): void {
  const server = app.withTypeProvider<ZodTypeProvider>();
  const onRequest = sessions.requireAdmin;

  /** The response schemas leave out the rest, such as the hash. */
  async function toAdminUser(user: User): Promise<AdminUser> {
    const identities = await database.identities.listForUser(user.id);
    return { ...user, signInMethods: signInMethodsOf(user, identities) };
  }

  server.route({
    ...listUsers,
    onRequest,
    handler: async (request) => {
      const { items, total } = await database.users.list(request.query);
      return {
        items: items.map((user) => ({
          ...user,
          signInMethods: signInMethodsOf(user, user.identities),
        })),
        total,
      };
    },
  });

  server.route({
    ...createUser,
    onRequest,
    handler: async (request, reply) => {
      const { username, email, role, temporaryPassword: password } = request.body;
      const created = await database.users.create({
        username,
        email,
        role,
        status: 'active',
        ...(await temporaryPassword(password)),
      });
      if (created.ok) return reply.code(201).send(await toAdminUser(created.user));
      switch (created.error) {
        case 'username_taken':
          return reply
            .code(409)
            .send({ code: 'username_taken', message: 'Another user has this username' });
        case 'email_taken':
          return reply
            .code(409)
            .send({ code: 'email_taken', message: 'Another user has this email address' });
        case 'identity_taken':
          throw new Error('A user without an identity was refused for one');
      }
    },
  });

  server.route({
    ...changeUserRole,
    onRequest,
    handler: async (request, reply) => {
      const { role } = request.body;
      const updated = await database.users.update(request.params.userId, { role });
      if (updated.ok) return reply.send(await toAdminUser(updated.user));
      if (updated.error === 'not_found') return reply.code(404).send(notFoundBody);
      return reply.code(409).send(lastAdminBody);
    },
  });

  server.route({
    ...approveUser,
    onRequest,
    handler: async (request, reply) => {
      const { userId } = request.params;
      const updated = await database.users.update(userId, { status: 'active' }, 'pending');
      if (updated.ok) return reply.send(await toAdminUser(updated.user));
      if (updated.error === 'not_found') return reply.code(404).send(notFoundBody);
      return reply.code(409).send(notPendingBody);
    },
  });

  server.route({
    ...declineUser,
    onRequest,
    handler: async (request, reply) => {
      const deleted = await database.users.delete(request.params.userId, 'pending');
      if (deleted.ok) return reply.code(204).send(null);
      if (deleted.error === 'not_found') return reply.code(404).send(notFoundBody);
      return reply.code(409).send(notPendingBody);
    },
  });

  server.route({
    ...disableUser,
    onRequest,
    handler: async (request, reply) => {
      const { userId } = request.params;
      const updated = await database.users.update(userId, { status: 'disabled' }, 'active');
      if (updated.ok) {
        // Only now. `sessions.start` relies on this order.
        await database.sessions.deleteForUser(userId);
        return reply.send(await toAdminUser(updated.user));
      }
      if (updated.error === 'not_found') return reply.code(404).send(notFoundBody);
      if (updated.error === 'last_admin') return reply.code(409).send(lastAdminBody);
      return reply.code(409).send({ code: 'not_active', message: 'This user is not active' });
    },
  });

  server.route({
    ...enableUser,
    onRequest,
    handler: async (request, reply) => {
      const { userId } = request.params;
      const user = await database.users.find(userId);
      if (!user) return reply.code(404).send(notFoundBody);
      // If disabling them was cut short, their old sessions would work again.
      if (user.status === 'disabled') await database.sessions.deleteForUser(userId);
      const updated = await database.users.update(userId, { status: 'active' }, 'disabled');
      if (updated.ok) return reply.send(await toAdminUser(updated.user));
      if (updated.error === 'not_found') return reply.code(404).send(notFoundBody);
      return reply.code(409).send({ code: 'not_disabled', message: 'This user is not disabled' });
    },
  });

  server.route({
    ...resetUserPassword,
    onRequest,
    handler: async (request, reply) => {
      const { userId } = request.params;
      // Changing your own password needs the current one, which this route doesn't ask for.
      if (userId === signedInUser(request).id) {
        return reply
          .code(409)
          .send({ code: 'own_account', message: 'Change your own password in settings' });
      }
      const changes = await temporaryPassword(request.body.temporaryPassword);
      const updated = await database.users.update(userId, changes);
      if (!updated.ok) {
        if (updated.error === 'not_found') return reply.code(404).send(notFoundBody);
        throw new Error('The password could not be reset');
      }
      // Only now. `sessions.start` relies on this order.
      await database.sessions.deleteForUser(userId);
      return reply.send(await toAdminUser(updated.user));
    },
  });

  server.route({
    ...deleteUser,
    onRequest,
    handler: async (request, reply) => {
      const { userId } = request.params;
      if (userId === signedInUser(request).id) {
        return reply
          .code(409)
          .send({ code: 'own_account', message: 'Another admin has to delete your account' });
      }
      const deleted = await database.users.delete(userId);
      if (deleted.ok) return reply.code(204).send(null);
      if (deleted.error === 'not_found') return reply.code(404).send(notFoundBody);
      return reply.code(409).send(lastAdminBody);
    },
  });
}
