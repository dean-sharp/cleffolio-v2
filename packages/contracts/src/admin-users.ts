import { z } from 'zod';
import {
  accountNotReady,
  changeErrors,
  changeRefused,
  errorResponse,
  internalError,
  invalidRequest,
  notFound,
  unauthenticated,
} from './errors.ts';
import { field, optionalField } from './fields.ts';
import { listQuery, page } from './lists.ts';
import { password } from './password.ts';
import { account, userRole, userStatus } from './users.ts';
import { id, timestamp } from './values.ts';

/** User management. Anyone who isn't an admin gets the standard 404 from all of these. */

export const adminUser = account.extend({ createdAt: timestamp });
export type AdminUser = z.infer<typeof adminUser>;

const params = z.object({ userId: id });

/** What every change here can send, besides its own result and 409. */
const errors = {
  ...changeErrors,
  401: unauthenticated,
  403: changeRefused,
  404: notFound,
} as const;

const lastAdmin = errorResponse('last_admin');
const ownAccount = errorResponse('own_account');
const notPending = errorResponse('not_pending');

export const listUsers = {
  method: 'GET',
  url: '/api/v1/admin/users',
  schema: {
    operationId: 'listUsers',
    summary: 'List the users',
    tags: ['admin'],
    querystring: listQuery(['displayName', 'username', 'createdAt'], {
      sort: 'displayName',
      order: 'asc',
    }).extend({ status: userStatus.optional().describe('Only users with this status.') }),
    response: {
      200: page(adminUser),
      400: invalidRequest,
      401: unauthenticated,
      403: accountNotReady,
      404: notFound,
      500: internalError,
    },
  },
} as const;

export const createUser = {
  method: 'POST',
  url: '/api/v1/admin/users',
  schema: {
    operationId: 'createUser',
    summary: 'Add a user with a temporary password',
    description: 'The password expires after 7 days, and has to be changed at the first sign-in.',
    tags: ['admin'],
    body: z.object({
      username: field.username,
      email: optionalField(field.email),
      temporaryPassword: password,
      role: userRole,
    }),
    response: {
      ...errors,
      201: adminUser,
      409: z.discriminatedUnion('code', [
        errorResponse('username_taken'),
        errorResponse('email_taken'),
      ]),
    },
  },
} as const;

export const changeUserRole = {
  method: 'PATCH',
  url: '/api/v1/admin/users/:userId',
  schema: {
    operationId: 'changeUserRole',
    summary: 'Make a user an admin, or stop them being one',
    tags: ['admin'],
    params,
    body: z.object({ role: userRole }),
    response: { ...errors, 200: adminUser, 409: lastAdmin },
  },
} as const;

export const approveUser = {
  method: 'POST',
  url: '/api/v1/admin/users/:userId/approve',
  schema: {
    operationId: 'approveUser',
    summary: 'Let a pending user in',
    tags: ['admin'],
    params,
    response: { ...errors, 200: adminUser, 409: notPending },
  },
} as const;

export const declineUser = {
  method: 'POST',
  url: '/api/v1/admin/users/:userId/decline',
  schema: {
    operationId: 'declineUser',
    summary: 'Turn a pending user away, which deletes their account',
    tags: ['admin'],
    params,
    response: { ...errors, 204: z.null(), 409: notPending },
  },
} as const;

export const disableUser = {
  method: 'POST',
  url: '/api/v1/admin/users/:userId/disable',
  schema: {
    operationId: 'disableUser',
    summary: 'Stop an active user signing in, and end their sessions',
    tags: ['admin'],
    params,
    response: {
      ...errors,
      200: adminUser,
      409: z.discriminatedUnion('code', [errorResponse('not_active'), lastAdmin]),
    },
  },
} as const;

export const enableUser = {
  method: 'POST',
  url: '/api/v1/admin/users/:userId/enable',
  schema: {
    operationId: 'enableUser',
    summary: 'Let a disabled user sign in again',
    tags: ['admin'],
    params,
    response: { ...errors, 200: adminUser, 409: errorResponse('not_disabled') },
  },
} as const;

export const resetUserPassword = {
  method: 'POST',
  url: '/api/v1/admin/users/:userId/reset-password',
  schema: {
    operationId: 'resetUserPassword',
    summary: 'Give a user a temporary password, and end their sessions',
    description:
      'The password expires after 7 days, and has to be changed at the next sign-in. An admin changes their own with `changePassword`, which needs the current one.',
    tags: ['admin'],
    params,
    body: z.object({ temporaryPassword: password }),
    response: { ...errors, 200: adminUser, 409: ownAccount },
  },
} as const;

export const deleteUser = {
  method: 'DELETE',
  url: '/api/v1/admin/users/:userId',
  schema: {
    operationId: 'deleteUser',
    summary: 'Delete a user and everything they own, for good',
    tags: ['admin'],
    params,
    response: {
      ...errors,
      204: z.null(),
      409: z.discriminatedUnion('code', [ownAccount, lastAdmin]),
    },
  },
} as const;
