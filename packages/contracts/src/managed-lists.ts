import { z } from 'zod';
import { accountNotReady, internalError, unauthenticated } from './errors.ts';
import { field } from './fields.ts';
import { id } from './values.ts';

/** The instruments and difficulty levels, which admins manage and everyone chooses from. */

export const managedItem = z.object({
  id,
  name: field.listItemName,
  retired: z
    .boolean()
    .describe('It still shows where it is used, but can’t be chosen for anything new.'),
});
export type ManagedItem = z.infer<typeof managedItem>;

const response = {
  200: z.object({ items: z.array(managedItem) }),
  401: unauthenticated,
  403: accountNotReady,
  500: internalError,
} as const;

export const listInstruments = {
  method: 'GET',
  url: '/api/v1/instruments',
  schema: {
    operationId: 'listInstruments',
    summary: 'List the instruments',
    description: 'All of them, by name, including retired ones.',
    tags: ['lists'],
    response,
  },
} as const;

export const listDifficultyLevels = {
  method: 'GET',
  url: '/api/v1/difficulty-levels',
  schema: {
    operationId: 'listDifficultyLevels',
    summary: 'List the difficulty levels',
    description: 'All of them, easiest first. Retired ones are included, and keep their place.',
    tags: ['lists'],
    response,
  },
} as const;
