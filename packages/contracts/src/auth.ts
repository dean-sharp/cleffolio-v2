import { z } from 'zod';
import {
  changeErrors,
  csrfFailed,
  errorResponse,
  internalError,
  invalidRequest,
  notFound,
} from './errors.ts';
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

/** Why signing in through the provider didn't work. */
export const providerSignInProblem = z.enum([
  'provider_cancelled',
  'provider_unreachable',
  'provider_failed',
  /** It took too long, or the browser lost the cookie that remembers what it started. */
  'provider_expired',
  /** Another account uses the address. They sign in to that one and link the provider in settings. */
  'email_in_use',
  'account_disabled',
]);
export type ProviderSignInProblem = z.infer<typeof providerSignInProblem>;

/** Where the web app finds the problem, in the query of the page that the person is sent back to. */
export const providerProblemParameter = 'signInProblem';

/** The browser itself goes to this address and the next, so they answer with where to go. */
export const startProviderSignIn = {
  method: 'GET',
  url: '/api/v1/auth/provider',
  schema: {
    operationId: 'startProviderSignIn',
    summary: 'Go to the sign-in provider',
    description: 'For a link, not for `fetch`. A 404 means that no provider is set up.',
    tags: ['auth'],
    querystring: z.object({
      keepSignedIn: z.enum(['true', 'false']).describe('As in `signIn`.'),
      returnTo: z
        .string()
        .optional()
        .describe(
          'The page of the app to show afterwards, such as `/practice?month=2026-12`. Anything else leads to the first page.',
        ),
    }),
    response: {
      302: z.null().describe('To the provider, or back to the app if that is not possible.'),
      400: invalidRequest,
      404: notFound,
      500: internalError,
    },
  },
} as const;

export const finishProviderSignIn = {
  method: 'GET',
  url: '/api/v1/auth/provider/callback',
  schema: {
    operationId: 'finishProviderSignIn',
    summary: 'Come back from the sign-in provider',
    description: `Only the provider sends people here. They go on to the page they asked for. Someone who came from their settings goes back there, as \`linkProvider\` and \`confirmWithProvider\` explain. If they could not be signed in, its query has \`${providerProblemParameter}\`: ${providerSignInProblem.options.map((problem) => `\`${problem}\``).join(', ')}.`,
    tags: ['auth'],
    response: {
      302: z.null().describe('To the app.'),
      404: notFound,
      500: internalError,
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
