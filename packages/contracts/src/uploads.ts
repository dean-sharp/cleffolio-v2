import { z } from 'zod';
import {
  bodyTooLarge,
  changeErrors,
  changeRefused,
  errorResponse,
  notFound,
  unauthenticated,
  unsupportedMediaType,
} from './errors.ts';
import { field } from './fields.ts';
import { managedItem } from './managed-lists.ts';
import { editionFormat, musicalKey, timeSignature } from './music.ts';
import { id } from './values.ts';

/** Files that have been uploaded and checked, but not yet saved as part of a piece. */

export const upload = z.object({
  id: id.describe('Saving the file keeps this as its ID.'),
  fileName: z.string().describe('What the user called it.'),
  format: editionFormat.describe('Found by checking the content, not from the name.'),
  size: z.number().int().min(0).describe('In bytes.'),
  suggested: z
    .object({
      title: field.title.describe('From the file, or else its name.'),
      composer: field.credit.nullable(),
      instruments: z.array(managedItem),
      key: musicalKey.nullable(),
      timeSignature: timeSignature.nullable(),
    })
    .describe('Details to start the form with.'),
});
export type Upload = z.infer<typeof upload>;

/**
 * A file in a form, as the server's parser gives it: an object with the name that was sent. What is in
 * the file can't be checked here, because it is streamed.
 */
const formFile = z
  .custom<{ filename: string }>(
    (value) =>
      typeof value === 'object' &&
      value !== null &&
      'filename' in value &&
      typeof value.filename === 'string',
    'Must be a file',
  )
  .meta({ type: 'string', format: 'binary' });

export const uploadFile = {
  method: 'POST',
  url: '/api/v1/uploads',
  schema: {
    operationId: 'uploadFile',
    summary: 'Upload one file',
    description:
      'It is checked, and then held until it is saved as part of a piece or discarded, for 24 hours at most.',
    tags: ['uploads'],
    consumes: ['multipart/form-data'],
    body: z.object({ file: formFile }),
    response: {
      ...changeErrors,
      201: upload,
      401: unauthenticated,
      403: changeRefused,
      413: z.discriminatedUnion('code', [
        bodyTooLarge,
        errorResponse('file_too_large').extend({
          maxBytes: z.number().int().describe('The largest file an admin allows.'),
        }),
      ]),
      415: z.discriminatedUnion('code', [
        // The request isn't a form.
        unsupportedMediaType,
        // The file isn't one of the types that can be music.
        errorResponse('unsupported_file_type'),
      ]),
      422: z.discriminatedUnion('code', [
        errorResponse('password_protected'),
        // Cut short, damaged, or made to use too much time or memory.
        errorResponse('unreadable_file'),
      ]),
    },
  },
} as const;

export const discardUpload = {
  method: 'DELETE',
  url: '/api/v1/uploads/:uploadId',
  schema: {
    operationId: 'discardUpload',
    summary: 'Discard an uploaded file that has not been saved',
    tags: ['uploads'],
    params: z.object({ uploadId: id }),
    response: {
      ...changeErrors,
      204: z.null(),
      401: unauthenticated,
      403: changeRefused,
      404: notFound,
    },
  },
} as const;
