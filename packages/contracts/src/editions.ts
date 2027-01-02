import { z } from 'zod';
import { changeErrors, changeRefused, errorResponse, notFound, unauthenticated } from './errors.ts';
import { field, optionalField } from './fields.ts';
import { editionKind, musicalKey, piece, timeSignature } from './music.ts';
import { id } from './values.ts';

/** The versions of a piece. Each change answers with the whole piece, because it can affect the rest. */

/** IDs in a request, each only once. */
const ids = z
  .array(id)
  .refine((list) => new Set(list).size === list.length, 'Must not have the same ID twice')
  .meta({ uniqueItems: true });
const someIds = ids.min(1).meta({ uniqueItems: true });

/** One isn't a waiting upload of this user's. It may have been saved or discarded, or be too old. */
const uploadNotFound = errorResponse('upload_not_found');
/** Several files were given for one edition, and only images can be pages. */
const notAllImages = errorResponse('not_all_images');
const tooManyPages = errorResponse('too_many_pages').extend({
  maxPages: z.number().int().describe('The most pages an admin allows in one edition.'),
});

const itemIds = z.array(id).describe('The instruments or levels it is about.');
/** One that the edition doesn't already have can't be chosen, because it is retired. */
const itemRetired = errorResponse('item_retired').extend({ itemIds });
/** There is no such instrument or level, such as when an admin has just deleted it. */
const itemNotFound = errorResponse('item_not_found').extend({ itemIds });

const details = {
  arranger: optionalField(field.credit),
  key: optionalField(musicalKey),
  timeSignature: optionalField(timeSignature),
  difficultyLevelId: optionalField(id),
  instrumentIds: ids.optional(),
};

/** An edition to make from uploads. Its format is that of its files. */
export const newEdition = z.object({
  name: field.editionName
    .optional()
    .describe(
      'Without one, it is `Original` if it is the only edition, and otherwise the name of its file.',
    ),
  kind: editionKind
    .optional()
    .describe('Without one, it is `tab` for Guitar Pro and `score` for any other format.'),
  ...details,
  uploadIds: someIds.describe('One file, or the pages in order if they are images.'),
});
export type NewEdition = z.infer<typeof newEdition>;

/** Every 409 of a route that makes editions. */
export const newEditionProblems = z.discriminatedUnion('code', [
  uploadNotFound,
  notAllImages,
  tooManyPages,
  itemRetired,
  itemNotFound,
]);

const params = z.object({ editionId: id });

/** What every change here can send, besides its own result and 409. */
const errors = {
  ...changeErrors,
  401: unauthenticated,
  403: changeRefused,
  404: notFound,
} as const;

export const addEdition = {
  method: 'POST',
  url: '/api/v1/pieces/:pieceId/editions',
  schema: {
    operationId: 'addEdition',
    summary: 'Add an edition to a piece, from uploaded files',
    description: 'The new one is last in the piece that is sent back.',
    tags: ['editions'],
    params: z.object({ pieceId: id }),
    body: newEdition,
    response: { ...errors, 201: piece, 409: newEditionProblems },
  },
} as const;

export const updateEdition = {
  method: 'PATCH',
  url: '/api/v1/editions/:editionId',
  schema: {
    operationId: 'updateEdition',
    summary: 'Change an edition’s details',
    description:
      'A field that is left out stays as it is. `instrumentIds` replaces them all. A retired instrument or level that the edition already has can be kept.',
    tags: ['editions'],
    params,
    body: z.object({
      name: field.editionName.optional(),
      kind: editionKind.optional(),
      ...details,
    }),
    response: {
      ...errors,
      200: piece,
      409: z.discriminatedUnion('code', [itemRetired, itemNotFound]),
    },
  },
} as const;

export const replaceEditionFiles = {
  method: 'PUT',
  url: '/api/v1/editions/:editionId/files',
  schema: {
    operationId: 'replaceEditionFiles',
    summary: 'Replace an edition’s file, or all its pages, with uploaded ones',
    description: 'The old files are deleted for good. The edition’s details stay as they are.',
    tags: ['editions'],
    params,
    body: z.object({ uploadIds: someIds.describe('As in `createPiece`.') }),
    response: {
      ...errors,
      200: piece,
      409: z.discriminatedUnion('code', [
        uploadNotFound,
        errorResponse('different_format'),
        notAllImages,
        tooManyPages,
      ]),
    },
  },
} as const;

export const deleteEdition = {
  method: 'DELETE',
  url: '/api/v1/editions/:editionId',
  schema: {
    operationId: 'deleteEdition',
    summary: 'Delete an edition and its files, for good',
    description: 'If it was the one that opens first, another takes its place.',
    tags: ['editions'],
    params,
    response: {
      ...errors,
      200: piece,
      // The piece has to be deleted instead.
      409: errorResponse('last_edition'),
    },
  },
} as const;

export const arrangePages = {
  method: 'PUT',
  url: '/api/v1/editions/:editionId/pages',
  schema: {
    operationId: 'arrangePages',
    summary: 'Reorder, add and remove the pages of an image edition',
    description:
      'All in one change, or nothing changes. The files of removed pages are deleted for good, so each has to be named in `removed`. The pages that the edition has now must be exactly the ones in `removed`, and in `pages` but not in `added`. If not, the answer is `pages_changed`: get the piece again. Either they were changed on another device, or an earlier try was saved and its answer was lost, so that what is in `added` is already there. `upload_not_found` is only about `added`, and only sent when the pages are as expected: upload that file again.',
    tags: ['editions'],
    params,
    body: z
      .object({
        pages: someIds.describe(
          'The pages in their new order: the IDs of files it has, and of uploads to add.',
        ),
        // Once a page is deleted, nothing says that its ID was ever one. Without this list, it would look
        // the same as an upload that has gone.
        added: ids.optional().describe('Which of `pages` are uploads.'),
        removed: ids.optional().describe('The IDs of the files to delete.'),
      })
      // Sets, because `pages.includes` takes seconds for the longest lists that fit in a request.
      .refine(
        ({ pages, added = [] }) => {
          const listed = new Set(pages);
          return added.every((page) => listed.has(page));
        },
        { path: ['added'], error: 'Must only have IDs that are in `pages`' },
      )
      .refine(
        ({ pages, removed = [] }) => {
          const kept = new Set(pages);
          return !removed.some((page) => kept.has(page));
        },
        { path: ['removed'], error: 'Must not have a page that is being kept' },
      ),
    response: {
      ...errors,
      200: piece,
      409: z.discriminatedUnion('code', [
        errorResponse('not_an_image_edition'),
        errorResponse('pages_changed'),
        uploadNotFound,
        notAllImages,
        tooManyPages,
      ]),
    },
  },
} as const;
