import { z } from 'zod';

/**
 * The body of an error response. Routes add their own codes for failures the caller can act on, such
 * as `errorResponse('email_taken')`.
 */
export function errorResponse<Code extends string>(code: Code) {
  return z.object({
    code: z.literal(code).describe('Identifies the error. Stays the same between releases.'),
    message: z.string().describe('Explains the error to a person. The wording may change.'),
  });
}

/** What every error response has in common, for code that handles any of them. */
export interface ErrorResponse {
  code: string;
  message: string;
}

/** 400: the request can't be read, or doesn't match the route's schema. */
export const invalidRequest = errorResponse('invalid_request').extend({
  issues: z.array(
    z.object({
      in: z.enum(['params', 'querystring', 'headers', 'body']),
      path: z
        .string()
        .describe('The value that is wrong, such as `/title` or `/pages/0`. `/` is all of it.'),
      message: z.string(),
    }),
  ),
});
export type InvalidRequest = z.infer<typeof invalidRequest>;

/** 401: nobody is signed in. */
export const unauthenticated = errorResponse('unauthenticated');

/** 403: the change didn't come from the app itself, so another site may have caused it. */
export const csrfFailed = errorResponse('csrf_failed');

/** 403: signed in, but an admin hasn't approved the account yet. */
export const accountPending = errorResponse('account_pending');

/** 403: signed in with a temporary password, which has to be replaced first. */
export const passwordChangeRequired = errorResponse('password_change_required');

/** Every 403 of a route that only reads. */
export const accountNotReady = z.discriminatedUnion('code', [
  accountPending,
  passwordChangeRequired,
]);

/** Every 403 of a route that changes something. */
export const changeRefused = z.discriminatedUnion('code', [
  csrfFailed,
  accountPending,
  passwordChangeRequired,
]);

/**
 * 404: it doesn't exist, or this user isn't allowed to have it or do this to it. The message is part
 * of the schema so that no route can word the two cases differently.
 */
export const notFound = errorResponse('not_found').extend({ message: z.literal('Not found') });

/** The only body a 404 may have. */
export const notFoundBody: z.infer<typeof notFound> = { code: 'not_found', message: 'Not found' };

/** 413: the body is bigger than the server accepts. */
export const bodyTooLarge = errorResponse('body_too_large');

/** 415: the body isn't in a format the route accepts. */
export const unsupportedMediaType = errorResponse('unsupported_media_type');

/** 500: something went wrong in the server. The details are only in the log. */
export const internalError = errorResponse('internal_error');

/**
 * What any route that changes something can send, whatever it does. Fastify reads the body of such a
 * request even when the route takes none.
 */
export const changeErrors = {
  400: invalidRequest,
  413: bodyTooLarge,
  415: unsupportedMediaType,
  500: internalError,
} as const;
