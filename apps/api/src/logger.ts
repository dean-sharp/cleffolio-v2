import { id } from '@cleffolio/contracts';
import { DatabaseError } from '@cleffolio/db';
import { LogController, type FastifyReply, type FastifyRequest } from 'fastify';
import { pino, type DestinationStream, type Logger } from 'pino';

/**
 * Logs must not hold titles, file names, email addresses, passwords or tokens. Nothing can recognise
 * a title, so this works the other way round: text is only written if it is known to be harmless.
 * - Text in a field is replaced, unless it is an ID.
 * - An error's message is left out, because it can quote the data it failed on.
 * - A request is logged as its route, with IDs but without its query string.
 *
 * What it can't check is the log message itself, so that has to be fixed text. Lint enforces it.
 */

const redacted = '[redacted]';
const maxDepth = 5;

const isId = (value: unknown): value is string => id.safeParse(value).success;

function safeValue(value: unknown, depth: number): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'number' || typeof value === 'boolean' || isId(value)) return value;
  if (value instanceof Date) return value;
  if (value instanceof Error) return describeError(value, depth);
  if (depth >= maxDepth) return redacted;
  if (Array.isArray(value)) return value.map((item) => safeValue(item, depth + 1));
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return safeFields(value, depth + 1);
  }
  return redacted;
}

function safeFields(fields: object, depth = 0): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, safeValue(value, depth)]),
  );
}

/** The fields of a child logger. Fastify makes one for each request, with a number it gives it. */
function safeBindings(bindings: { reqId?: unknown }): Record<string, unknown> {
  const { reqId } = bindings;
  const isRequestNumber = typeof reqId === 'string' && /^req-[0-9a-z]+$/.test(reqId);
  return { ...safeFields(bindings), ...(isRequestNumber && { reqId }) };
}

/** Where the error was thrown, without the message that a stack starts with. */
function stackFrames({ stack, message }: Error): string | undefined {
  const start = stack?.indexOf(message) ?? -1;
  // The message was changed after the stack was made, so the old one can't be found to remove it.
  if (!stack || start < 0) return undefined;
  const frames = stack.slice(start + message.length).split('\n');
  return frames.filter((line) => /^ {4}at /.test(line)).join('\n');
}

function describeError(error: unknown, depth = 0): Record<string, unknown> {
  // Anything can be thrown, including text.
  if (!(error instanceof Error)) return { type: typeof error };
  const { code } = error as NodeJS.ErrnoException;
  return {
    type: error.constructor.name,
    // The database package makes sure that these don't quote values.
    message: error instanceof DatabaseError ? error.message : redacted,
    ...(typeof code === 'string' && /^[A-Z0-9_]+$/.test(code) && { code }),
    stack: stackFrames(error),
    ...(error.cause !== undefined &&
      depth < maxDepth && { cause: describeError(error.cause, depth + 1) }),
  };
}

/** The route's pattern, with the IDs filled in: other parts of a path can be anything. */
function safeUrl({ routeOptions, params }: FastifyRequest): string {
  if (!routeOptions.url) return '[no such route]';
  const values = params as Record<string, unknown>;
  return routeOptions.url.replace(/:(\w+)/g, (placeholder, name: string) => {
    const value = values[name];
    return isId(value) ? value : placeholder;
  });
}

// Anything can be logged under these names, and logging must never be what breaks a request.
const serializers = {
  req: (request: Partial<FastifyRequest> | null) =>
    request?.routeOptions
      ? {
          method: request.method,
          url: safeUrl(request as FastifyRequest),
          remoteAddress: request.ip,
        }
      : redacted,
  res: (reply: Partial<FastifyReply> | null) => ({ statusCode: safeValue(reply?.statusCode, 0) }),
  err: (error: unknown) => describeError(error),
};

/** Structured JSON to stdout, or to another stream in tests. */
export function createLogger(stream?: DestinationStream): Logger {
  const logger = pino(
    {
      serializers,
      formatters: {
        log({ req, res, err, ...fields }) {
          // The serializers above deal with these three.
          return {
            ...safeFields(fields),
            ...(req !== undefined && { req }),
            ...(res !== undefined && { res }),
            ...(err !== undefined && { err }),
          };
        },
      },
      hooks: {
        logMethod([first, second], method) {
          // Values to fill in to the message are dropped, because they would become part of it.
          if (typeof first === 'string') {
            method.call(this, first);
          } else {
            // Without a message, pino would use the error's.
            method.call(this, first, typeof second === 'string' ? second : 'No message');
          }
        },
      },
    },
    stream ?? pino.destination(1),
  );

  // Pino doesn't apply `formatters.log` to the fields of a child logger. Children inherit these two.
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with the right `this` below
  const { child, setBindings } = logger;
  logger.child = function (this: Logger, bindings: object, options?: object) {
    // A prefix would become part of the message.
    return child.call(this, safeBindings(bindings), options && { ...options, msgPrefix: '' });
  } as typeof logger.child;
  logger.setBindings = function (this: Logger, bindings: object) {
    setBindings.call(this, safeBindings(bindings));
  };
  return logger;
}

/** Replaces the messages of Fastify's own that quote the URL or an error. */
export class SafeLogController extends LogController {
  override defaultErrorLog(error: Error, request: FastifyRequest, reply: FastifyReply): void {
    reply.log.error({ req: request, res: reply, err: error }, 'The error handler failed');
  }

  override writeHeadError(error: Error, request: FastifyRequest, reply: FastifyReply): void {
    reply.log.warn({ req: request, res: reply, err: error }, 'The headers could not be sent');
  }

  override headersAlreadySent(error: Error, request: FastifyRequest, reply: FastifyReply): void {
    reply.log.warn({ req: request, err: error }, 'The reply was already sent');
  }
}
