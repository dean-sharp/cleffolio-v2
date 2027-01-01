import { z } from 'zod';
import {
  accountPending,
  changeErrors,
  changeRefused,
  csrfFailed,
  errorResponse,
  internalError,
  unauthenticated,
} from './errors.ts';
import { field, optionalField } from './fields.ts';
import { existingPassword, password } from './password.ts';
import { currentUser, theme } from './users.ts';

/** The person who is signed in, and their own settings. */

const tooManyAttempts = errorResponse('too_many_attempts');

/** Not a 401, which would tell the app that the session has ended. */
const wrongPassword = errorResponse('wrong_password');

/** For a user who signs in through the provider, and so has no password and gets their email from it. */
const providerAccount = errorResponse('provider_account');

export const getCurrentUser = {
  method: 'GET',
  url: '/api/v1/me',
  schema: {
    operationId: 'getCurrentUser',
    summary: 'Get the user who is signed in',
    description: 'Also works for a user who is pending, or who has to change their password.',
    tags: ['me'],
    response: { 200: currentUser, 401: unauthenticated, 500: internalError },
  },
} as const;

export const updateCurrentUser = {
  method: 'PATCH',
  url: '/api/v1/me',
  schema: {
    operationId: 'updateCurrentUser',
    summary: 'Change your display name or theme',
    description: 'A field that is left out stays as it is.',
    tags: ['me'],
    body: z.object({ displayName: field.displayName.optional(), theme: theme.optional() }),
    response: { ...changeErrors, 200: currentUser, 401: unauthenticated, 403: changeRefused },
  },
} as const;

export const changeEmail = {
  method: 'POST',
  url: '/api/v1/me/email',
  schema: {
    operationId: 'changeEmail',
    summary: 'Change or remove your email address',
    description:
      'Only for a user with a password. The email address of the others comes from the sign-in provider.',
    tags: ['me'],
    body: z.object({
      // Has to be sent, so that leaving it out by mistake doesn't remove the address.
      email: optionalField(field.email).nonoptional(),
      currentPassword: existingPassword,
    }),
    response: {
      ...changeErrors,
      200: currentUser,
      401: unauthenticated,
      403: changeRefused,
      409: z.discriminatedUnion('code', [
        wrongPassword,
        providerAccount,
        errorResponse('email_taken'),
      ]),
      429: tooManyAttempts,
    },
  },
} as const;

export const changePassword = {
  method: 'POST',
  url: '/api/v1/me/password',
  schema: {
    operationId: 'changePassword',
    summary: 'Change your password',
    description:
      'Signs out your other sessions. This is how a temporary password is replaced, so it works for a user who has to do that. `temporary_password_expired` is only sent when the current password was right. An admin then has to set another.',
    tags: ['me'],
    body: z.object({ currentPassword: existingPassword, newPassword: password }),
    response: {
      ...changeErrors,
      200: currentUser,
      401: unauthenticated,
      403: z.discriminatedUnion('code', [csrfFailed, accountPending]),
      409: z.discriminatedUnion('code', [
        wrongPassword,
        providerAccount,
        // Otherwise a temporary password could be kept for good.
        errorResponse('password_unchanged'),
        // It can expire while its user is signed in.
        errorResponse('temporary_password_expired'),
      ]),
      429: tooManyAttempts,
    },
  },
} as const;
