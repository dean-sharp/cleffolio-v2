import type { ErrorResponse, InvalidRequest } from '@cleffolio/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

function sendInvalidRequest(reply: FastifyReply, issues: InvalidRequest['issues']) {
  const body: InvalidRequest = {
    code: 'invalid_request',
    message: 'The request is not valid',
    issues,
  };
  return reply.code(400).send(body);
}

/** Turns everything that goes wrong into one of the agreed error bodies. */
export function handleError(error: unknown, request: FastifyRequest, reply: FastifyReply) {
  if (hasZodFastifySchemaValidationErrors(error)) {
    const where = error.validationContext ?? 'body';
    return sendInvalidRequest(
      reply,
      error.validation.map((issue) => ({
        in: where,
        path: issue.instancePath,
        message: issue.message ?? 'Not valid',
      })),
    );
  }

  // Requests that Fastify refuses before validation. They are listed by code, because an error from
  // elsewhere can have a 4xx status without the caller being at fault.
  switch (error instanceof Error && 'code' in error && error.code) {
    case 'FST_ERR_CTP_INVALID_JSON_BODY':
    case 'FST_ERR_CTP_EMPTY_JSON_BODY':
    case 'FST_ERR_CTP_INVALID_CONTENT_LENGTH':
      return sendInvalidRequest(reply, [
        { in: 'body', path: '/', message: 'Empty, incomplete or not valid JSON' },
      ]);
    case 'FST_ERR_BAD_URL':
    case 'FST_ERR_MAX_PARAM_LENGTH':
      return sendInvalidRequest(reply, [
        { in: 'params', path: '/', message: 'Too long or wrongly encoded' },
      ]);
    case 'FST_ERR_CTP_BODY_TOO_LARGE': {
      const body: ErrorResponse = { code: 'body_too_large', message: 'The request is too large' };
      return reply.code(413).send(body);
    }
    case 'FST_ERR_CTP_INVALID_MEDIA_TYPE': {
      const body: ErrorResponse = {
        code: 'unsupported_media_type',
        message: 'The request is in a format this route does not accept',
      };
      return reply.code(415).send(body);
    }
  }

  // The error only. The request's body and query can hold titles and email addresses.
  request.log.error({ err: error }, 'Request failed');
  const body: ErrorResponse = { code: 'internal_error', message: 'Something went wrong' };
  return reply.code(500).send(body);
}
