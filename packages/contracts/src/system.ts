import { z } from 'zod';
import { errorResponse, internalError } from './errors.ts';

/**
 * About the server itself. These aren't under `/api/v1`, because a client asks for them to find out
 * which versions there are.
 */

export const meta = z.object({
  version: z.string().describe('The version of Cleffolio that is running.'),
  apiVersions: z.array(z.string()).describe('The API versions it supports, such as `v1`.'),
  minimumMobileVersion: z
    .string()
    .nullable()
    .describe('The oldest mobile app that works with it. Null while any version does.'),
});
export type Meta = z.infer<typeof meta>;

export const getMeta = {
  method: 'GET',
  url: '/api/meta',
  schema: {
    operationId: 'getMeta',
    summary: 'Get the version of the app and of its API',
    tags: ['system'],
    response: { 200: meta, 500: internalError },
  },
} as const;

export const getLiveness = {
  method: 'GET',
  url: '/api/health/live',
  schema: {
    operationId: 'getLiveness',
    summary: 'Check that the process is running',
    tags: ['system'],
    response: { 200: z.object({ status: z.literal('live') }), 500: internalError },
  },
} as const;

export const getReadiness = {
  method: 'GET',
  url: '/api/health/ready',
  schema: {
    operationId: 'getReadiness',
    summary: 'Check that the app can be used',
    description: 'The database responds, its migrations are done and the data folder is writable.',
    tags: ['system'],
    response: {
      200: z.object({ status: z.literal('ready') }),
      500: internalError,
      503: errorResponse('not_ready'),
    },
  },
} as const;
