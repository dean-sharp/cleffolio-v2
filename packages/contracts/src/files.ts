import { z } from 'zod';
import {
  accountNotReady,
  errorResponse,
  internalError,
  invalidRequest,
  notFound,
  unauthenticated,
} from './errors.ts';
import { id } from './values.ts';

/** The music itself. These answer with the file, so the schema of a success only describes it. */

const fileContent = (description: string) => ({
  description,
  content: {
    'application/octet-stream': { schema: z.unknown().meta({ type: 'string', format: 'binary' }) },
  },
});

const response = {
  200: fileContent('The whole file. Its `Content-Type` is the type found by checking it.'),
  206: fileContent('The part that the `Range` header asked for.'),
  400: invalidRequest,
  401: unauthenticated,
  403: accountNotReady,
  404: notFound,
  416: errorResponse('range_not_satisfiable'),
  500: internalError,
} as const;

export const getFile = {
  method: 'GET',
  url: '/api/v1/files/:fileId',
  schema: {
    operationId: 'getFile',
    summary: 'Get a file, to show or to download',
    description: 'If it is saved, its name is made from the title of the piece.',
    tags: ['files'],
    params: z.object({ fileId: id }),
    response,
  },
} as const;

export const downloadEdition = {
  method: 'GET',
  url: '/api/v1/editions/:editionId/download',
  schema: {
    operationId: 'downloadEdition',
    summary: 'Download an edition',
    description:
      'The file, or one zip if it has several pages. Its name is made from the title of the piece. A zip is always sent whole.',
    tags: ['files'],
    params: z.object({ editionId: id }),
    response,
  },
} as const;
