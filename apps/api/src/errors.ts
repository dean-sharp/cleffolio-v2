import { STATUS_CODES } from 'node:http';
import type { Socket } from 'node:net';
import type { ErrorResponse, InvalidRequest } from '@cleffolio/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { securityHeaders } from './security-headers.ts';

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

/**
 * Answers a request that Node.js can't read, so there is no request or reply to work with. The same
 * answers as Fastify's own handler, which can't be given the security headers.
 */
export function handleUnreadableRequest(error: NodeJS.ErrnoException, socket: Socket): void {
  // The connection is already gone.
  if (error.code === 'ECONNRESET' || socket.destroyed) return;
  const [statusCode, message] =
    error.code === 'ERR_HTTP_REQUEST_TIMEOUT'
      ? [408, 'Client Timeout']
      : error.code === 'HPE_HEADER_OVERFLOW'
        ? [431, 'Exceeded maximum allowed HTTP header size']
        : [400, 'Client Error'];
  const status = STATUS_CODES[statusCode];
  const body = JSON.stringify({ error: status, message, statusCode });
  const headers = {
    'content-length': Buffer.byteLength(body),
    'content-type': 'application/json',
    ...securityHeaders,
  };
  const lines = Object.entries(headers).map(([name, value]) => `${name}: ${String(value)}`);
  if (socket.writable) {
    socket.write(
      [`HTTP/1.1 ${String(statusCode)} ${String(status)}`, ...lines, '', body].join('\r\n'),
    );
  }
  socket.destroy(error);
}
