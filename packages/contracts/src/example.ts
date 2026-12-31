import { z } from 'zod';
import {
  accountNotReady,
  internalError,
  invalidRequest,
  notFound,
  unauthenticated,
} from './errors.ts';
import { field } from './fields.ts';
import { listQuery, page } from './lists.ts';
import { id, timestamp } from './values.ts';

// The pattern to copy, explained in the README. It isn't exported from the package, because the app
// has no such route.

export const exampleNote = z.object({
  id,
  title: field.title,
  createdAt: timestamp,
});
export type ExampleNote = z.infer<typeof exampleNote>;

export const listExampleNotes = {
  method: 'GET',
  url: '/api/v1/example-folders/:folderId/notes',
  schema: {
    operationId: 'listExampleNotes',
    summary: 'List the notes in a folder',
    tags: ['examples'],
    params: z.object({ folderId: id }),
    querystring: listQuery(['title', 'createdAt'], { sort: 'title', order: 'asc' }),
    response: {
      200: page(exampleNote),
      400: invalidRequest,
      401: unauthenticated,
      403: accountNotReady,
      404: notFound,
      500: internalError,
    },
  },
} as const;
