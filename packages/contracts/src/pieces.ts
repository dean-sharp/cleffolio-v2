import { z } from 'zod';
import { newEdition, newEditionProblems } from './editions.ts';
import {
  accountNotReady,
  changeErrors,
  changeRefused,
  errorResponse,
  internalError,
  invalidRequest,
  notFound,
  unauthenticated,
} from './errors.ts';
import { field, optionalField, optionalQueryText } from './fields.ts';
import { listQuery, page } from './lists.ts';
import { piece, pieceSummary } from './music.ts';
import { id } from './values.ts';

/** A user's music. Everything here leaves out, or answers 404 for, what this user can't see. */

const params = z.object({ pieceId: id });

const details = {
  description: optionalField(field.notes),
  composer: optionalField(field.credit),
  style: optionalField(field.label),
  source: optionalField(field.credit),
};

const errors = { ...changeErrors, 401: unauthenticated, 403: changeRefused } as const;

export const createPiece = {
  method: 'POST',
  url: '/api/v1/pieces',
  schema: {
    operationId: 'createPiece',
    summary: 'Save uploaded files as a piece',
    description:
      'All of it is saved, or nothing is, and then the uploads can still be used. The first edition is the one that opens first.',
    tags: ['pieces'],
    body: z.object({
      title: field.title,
      ...details,
      editions: z.array(newEdition).min(1),
    }),
    response: {
      ...errors,
      201: piece,
      409: newEditionProblems,
    },
  },
} as const;

export const listPieces = {
  method: 'GET',
  url: '/api/v1/pieces',
  schema: {
    operationId: 'listPieces',
    summary: 'List the pieces in your library',
    description:
      'Composers sort by surname, with pieces that have none last in either direction. A piece you have never opened sorts as the oldest.',
    tags: ['pieces'],
    querystring: listQuery(['title', 'composer', 'createdAt', 'lastOpenedAt'], {
      sort: 'createdAt',
      order: 'desc',
    }).extend({
      search: optionalQueryText(field.search).describe(
        'Only pieces with every one of these words somewhere in their details, ignoring case and accents.',
      ),
    }),
    response: {
      200: page(pieceSummary),
      400: invalidRequest,
      401: unauthenticated,
      403: accountNotReady,
      500: internalError,
    },
  },
} as const;

export const getPiece = {
  method: 'GET',
  url: '/api/v1/pieces/:pieceId',
  schema: {
    operationId: 'getPiece',
    summary: 'Get a piece and its editions',
    tags: ['pieces'],
    params,
    response: {
      200: piece,
      400: invalidRequest,
      401: unauthenticated,
      403: accountNotReady,
      404: notFound,
      500: internalError,
    },
  },
} as const;

export const updatePiece = {
  method: 'PATCH',
  url: '/api/v1/pieces/:pieceId',
  schema: {
    operationId: 'updatePiece',
    summary: 'Change a piece’s details, or which edition opens first',
    description: 'A field that is left out stays as it is.',
    tags: ['pieces'],
    params,
    body: z.object({
      title: field.title.optional(),
      ...details,
      primaryEditionId: id.optional(),
    }),
    response: {
      ...errors,
      200: piece,
      404: notFound,
      // The one to open first isn't an edition of this piece.
      409: errorResponse('edition_not_found'),
    },
  },
} as const;

export const deletePiece = {
  method: 'DELETE',
  url: '/api/v1/pieces/:pieceId',
  schema: {
    operationId: 'deletePiece',
    summary: 'Delete a piece and all its files, for good',
    tags: ['pieces'],
    params,
    response: { ...errors, 204: z.null(), 404: notFound },
  },
} as const;

/** More than this wouldn't help someone choose. */
const maxSuggestions = 10;

export const listSuggestions = {
  method: 'GET',
  url: '/api/v1/suggestions',
  schema: {
    operationId: 'listSuggestions',
    summary: 'Suggest a composer, arranger or style',
    description: `Up to ${String(maxSuggestions)} that are already used on pieces you can see.`,
    tags: ['pieces'],
    querystring: z.object({
      field: z.enum(['composer', 'arranger', 'style']),
      text: optionalQueryText(field.search).describe(
        'What has been typed so far. Case and accents are ignored.',
      ),
    }),
    response: {
      200: z.object({ items: z.array(field.credit).max(maxSuggestions) }),
      400: invalidRequest,
      401: unauthenticated,
      403: accountNotReady,
      500: internalError,
    },
  },
} as const;
