import { z } from 'zod';
import {
  accountPending,
  changeErrors,
  changeRefused,
  csrfFailed,
  errorResponse,
  internalError,
  notFound,
  unauthenticated,
} from './errors.ts';
import { field, optionalField } from './fields.ts';
import { existingPassword, password } from './password.ts';
import { currentUser, theme } from './users.ts';

/** The person who is signed in, and their own settings. */

const tooManyAttempts = errorResponse('too_many_attempts');

/** Not a 401, which would tell the app that the session has ended. */
const wrongPassword = errorResponse('wrong_password');

/** For a user with no password, who proves who they are by signing in through the provider again. */
const signInAgain = errorResponse('sign_in_again');

const currentPassword = existingPassword
  .optional()
  .describe(
    'Needed if the user has a password. One who has none signs in through the provider again first.',
  );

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
    tags: ['me'],
    body: z.object({
      // Has to be sent, so that leaving it out by mistake doesn't remove the address.
      email: optionalField(field.email).nonoptional(),
      currentPassword,
    }),
    response: {
      ...changeErrors,
      200: currentUser,
      401: unauthenticated,
      403: changeRefused,
      409: z.discriminatedUnion('code', [wrongPassword, signInAgain, errorResponse('email_taken')]),
      429: tooManyAttempts,
    },
  },
} as const;

export const changePassword = {
  method: 'POST',
  url: '/api/v1/me/password',
  schema: {
    operationId: 'changePassword',
    summary: 'Change your password, or set a first one',
    description:
      'Signs out your other sessions. This is how a temporary password is replaced, so it works for a user who has to do that. `temporary_password_expired` is only sent when the current password was right. An admin then has to set another.',
    tags: ['me'],
    body: z.object({ currentPassword, newPassword: password }),
    response: {
      ...changeErrors,
      200: currentUser,
      401: unauthenticated,
      403: z.discriminatedUnion('code', [csrfFailed, accountPending]),
      409: z.discriminatedUnion('code', [
        wrongPassword,
        signInAgain,
        // Otherwise a temporary password could be kept for good.
        errorResponse('password_unchanged'),
        // It can expire while its user is signed in.
        errorResponse('temporary_password_expired'),
      ]),
      429: tooManyAttempts,
    },
  },
} as const;

const providerUnreachable = errorResponse('provider_unreachable');

const providerAddress = z.object({
  address: z.string().describe('Where the browser has to go next, which is at the provider.'),
});

/** What became of someone who went to the provider from their settings. */
export const providerReturn = z.enum([
  'linked',
  'confirmed_change_email',
  'confirmed_set_password',
  'provider_cancelled',
  'provider_failed',
  /** It took too long, or they signed out or changed their password in the meantime. */
  'provider_expired',
  /** The account at the provider belongs to another user. */
  'provider_taken',
  'provider_already_linked',
  /** They confirmed with an account at the provider that isn't the one linked to them. */
  'provider_other_account',
  /** The provider let them through without asking them to sign in again. */
  'provider_not_recent',
  /** The provider didn't say when they signed in, so it may not have asked them to. */
  'provider_time_missing',
]);
export type ProviderReturn = z.infer<typeof providerReturn>;

/** Where the web app finds it, in the query of the settings page. */
export const providerReturnParameter = 'providerReturn';

const comesBack = `They come back to the settings page, with \`${providerReturnParameter}\` in its query.`;

export const linkProvider = {
  method: 'POST',
  url: '/api/v1/me/provider/link',
  schema: {
    operationId: 'linkProvider',
    summary: 'Start linking the sign-in provider',
    description: `Gives the address to send the browser to. ${comesBack} A 404 means that no provider is set up.`,
    tags: ['me'],
    body: z.object({ currentPassword }),
    response: {
      ...changeErrors,
      200: providerAddress,
      401: unauthenticated,
      403: changeRefused,
      404: notFound,
      409: z.discriminatedUnion('code', [
        wrongPassword,
        errorResponse('provider_already_linked'),
        providerUnreachable,
      ]),
      429: tooManyAttempts,
    },
  },
} as const;

/** What a user without a password can confirm by signing in through the provider again. */
export const confirmPurpose = z.enum(['change_email', 'set_password']);
export type ConfirmPurpose = z.infer<typeof confirmPurpose>;

export const confirmWithProvider = {
  method: 'POST',
  url: '/api/v1/me/provider/confirm',
  schema: {
    operationId: 'confirmWithProvider',
    summary: 'Start signing in through the provider again, in place of giving a password',
    description: `For a user without a password. Gives the address to send the browser to. ${comesBack} For 5 minutes after they signed in there, this session can change the email address or set a first password. A 404 means that no provider is set up.`,
    tags: ['me'],
    body: z.object({
      purpose: confirmPurpose.describe('What the settings page should go on with afterwards.'),
    }),
    response: {
      ...changeErrors,
      200: providerAddress,
      401: unauthenticated,
      403: changeRefused,
      404: notFound,
      409: z.discriminatedUnion('code', [
        errorResponse('provider_not_linked'),
        providerUnreachable,
      ]),
    },
  },
} as const;

export const unlinkProvider = {
  method: 'POST',
  url: '/api/v1/me/provider/unlink',
  schema: {
    operationId: 'unlinkProvider',
    summary: 'Stop signing in through the provider',
    tags: ['me'],
    body: z.object({ currentPassword }),
    response: {
      ...changeErrors,
      200: currentUser,
      401: unauthenticated,
      403: changeRefused,
      409: z.discriminatedUnion('code', [
        wrongPassword,
        errorResponse('provider_not_linked'),
        errorResponse('last_sign_in_method'),
      ]),
      429: tooManyAttempts,
    },
  },
} as const;
