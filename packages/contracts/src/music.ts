import { z } from 'zod';
import { field } from './fields.ts';
import { managedItem } from './managed-lists.ts';
import { id, timestamp } from './values.ts';

/** What pieces and editions are made of. The routes are in `pieces.ts`, `editions.ts` and `files.ts`. */

/** The 15 major and 15 minor keys, each from no sharps or flats to seven sharps, then seven flats. */
export const musicalKey = z.enum([
  'c-major',
  'g-major',
  'd-major',
  'a-major',
  'e-major',
  'b-major',
  'f-sharp-major',
  'c-sharp-major',
  'f-major',
  'b-flat-major',
  'e-flat-major',
  'a-flat-major',
  'd-flat-major',
  'g-flat-major',
  'c-flat-major',
  'a-minor',
  'e-minor',
  'b-minor',
  'f-sharp-minor',
  'c-sharp-minor',
  'g-sharp-minor',
  'd-sharp-minor',
  'a-sharp-minor',
  'd-minor',
  'g-minor',
  'c-minor',
  'f-minor',
  'b-flat-minor',
  'e-flat-minor',
  'a-flat-minor',
]);
export type MusicalKey = z.infer<typeof musicalKey>;

/** `{ top: 7, bottom: 8 }` is 7/8. */
export const timeSignature = z.object({
  top: z.number().int().min(1).max(32),
  bottom: z.literal([1, 2, 4, 8, 16, 32]),
});
export type TimeSignature = z.infer<typeof timeSignature>;

/** `images` is one or more pages, each an image. Every other format is a single file. */
export const editionFormat = z.enum(['pdf', 'images', 'musicxml', 'guitarpro']);
export type EditionFormat = z.infer<typeof editionFormat>;

/** Shown as "Type". */
export const editionKind = z.enum(['score', 'part', 'tab', 'lead-sheet']);
export type EditionKind = z.infer<typeof editionKind>;

/** A saved file. Where it is on the server is never sent. */
export const pieceFile = z.object({
  id,
  mimeType: z.string().describe('Found by checking the content, such as `application/pdf`.'),
  size: z.number().int().min(0).describe('In bytes.'),
});
export type PieceFile = z.infer<typeof pieceFile>;

/** A version of a piece in one format. */
export const edition = z.object({
  id,
  name: field.editionName,
  format: editionFormat,
  kind: editionKind,
  arranger: field.credit.nullable(),
  key: musicalKey.nullable(),
  timeSignature: timeSignature.nullable(),
  difficultyLevel: managedItem.nullable(),
  instruments: z.array(managedItem),
  files: z.array(pieceFile).describe('The pages in order, for `images`. Otherwise the one file.'),
});
export type Edition = z.infer<typeof edition>;

export const pieceStatus = z.enum(['want-to-learn', 'learning', 'polishing', 'repertoire']);
export type PieceStatus = z.infer<typeof pieceStatus>;

export const tag = z.object({ id, name: field.listItemName });
export type Tag = z.infer<typeof tag>;

/** What the list and the details have in common. */
const pieceBase = z.object({
  id,
  title: field.title,
  composer: field.credit.nullable(),
  style: field.label.nullable(),
  source: field.credit.nullable(),
  status: pieceStatus.nullable().describe('This user’s own. Nobody else sees it.'),
  tags: z.array(tag).describe('This user’s own. Nobody else sees them.'),
  createdAt: timestamp,
  updatedAt: timestamp,
});

/** A piece in the list. It has no files, because there can be hundreds for each piece. */
export const pieceSummary = pieceBase.extend({
  primaryEdition: edition.omit({ files: true }),
  lastOpenedAt: timestamp
    .nullable()
    .describe('When this user last opened its score. Null if never. Nobody else sees it.'),
});
export type PieceSummary = z.infer<typeof pieceSummary>;

export const piece = pieceBase.extend({
  description: field.notes.nullable(),
  primaryEditionId: id
    .nullable()
    .describe('The edition that opens first. Null only when there are no editions.'),
  editions: z.array(edition),
});
export type Piece = z.infer<typeof piece>;
