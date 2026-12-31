import { z } from 'zod';
import { changeErrors, csrfFailed, errorResponse, internalError } from './errors.ts';
import { field, optionalField } from './fields.ts';
import { existingPassword, password } from './password.ts';
import { currentUser } from './users.ts';

/** Setting up, signing in and signing out. Nobody needs to be signed in for any of these. */

export const signInOptions = z.object({
  needsSetup: z.boolean().describe('There are no users yet, so the first one has to be created.'),
  requiresHttps: z
    .boolean()
    .describe('Signing in only works over HTTPS, because `ALLOW_HTTP` is off.'),
  provider: z
    .object({ name: z.string().describe('The name for its button, such as `Google`.') })
    .nullable()
    .describe('The OpenID Connect provider. Null when none is set up.'),
});
export type SignInOptions = z.infer<typeof signInOptions>;

export const getSignInOptions = {
  method: 'GET',
  url: '/api/v1/auth/options',
  schema: {
    operationId: 'getSignInOptions',
    summary: 'Find out whether to set up or sign in, and how',
    tags: ['auth'],
    response: { 200: signInOptions, 500: internalError },
  },
} as const;

export const setUp = {
  method: 'POST',
  url: '/api/v1/auth/setup',
  schema: {
    operationId: 'setUp',
    summary: 'Create the first user, an admin, and sign them in',
    tags: ['auth'],
    body: z.object({ username: field.username, email: optionalField(field.email), password }),
    response: {
      ...changeErrors,
      201: currentUser,
      403: csrfFailed,
      409: errorResponse('already_set_up'),
    },
  },
} as const;

/**
 * Null for a name that breaks the username rule, so that nobody can have it. Answer that like any
 * other unknown name, and count it towards the limits, but don't look it up or keep it: it can be any
 * length, and PostgreSQL refuses some characters.
 */
const signInUsername = z.string().transform((text) => field.username.safeParse(text).data ?? null);

export const signIn = {
  method: 'POST',
  url: '/api/v1/auth/sign-in',
  schema: {
    operationId: 'signIn',
    summary: 'Sign in with a username and password',
    description:
      'A wrong password, an unknown username and a disabled account all get `wrong_credentials`. `temporary_password_expired` is only sent when the password was right.',
    tags: ['auth'],
    body: z.object({
      username: signInUsername,
      password: existingPassword,
      keepSignedIn: z
        .boolean()
        .describe(
          'True ends the session after 30 days without use. False ends it with the browser, or after 12 hours.',
        ),
    }),
    response: {
      ...changeErrors,
      200: currentUser,
      401: z.discriminatedUnion('code', [
        errorResponse('wrong_credentials'),
        errorResponse('temporary_password_expired'),
      ]),
      403: csrfFailed,
      429: errorResponse('too_many_attempts'),
    },
  },
} as const;

export const signOut = {
  method: 'POST',
  url: '/api/v1/auth/sign-out',
  schema: {
    operationId: 'signOut',
    summary: 'End this session',
    description: 'Also succeeds when nobody is signed in, such as when the session has expired.',
    tags: ['auth'],
    response: { ...changeErrors, 204: z.null(), 403: csrfFailed },
  },
} as const;
