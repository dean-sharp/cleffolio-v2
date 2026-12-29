import { z } from 'zod';

export const sortOrder = z.enum(['asc', 'desc']);

/**
 * The query string of a route that returns a list. Add filters with `.extend()`.
 *
 * Values in a query string arrive as text, so the numbers are converted.
 */
export function listQuery<const Fields extends readonly [string, ...string[]]>(
  sortFields: Fields,
  defaults: { sort: NoInfer<Fields[number]>; order: z.infer<typeof sortOrder> },
) {
  return z.object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
    sort: z.literal(sortFields).default(defaults.sort),
    order: sortOrder.default(defaults.order),
  });
}

/** One page of a list. */
export function page<Item extends z.ZodType>(item: Item) {
  return z.object({
    items: z.array(item),
    total: z
      .number()
      .int()
      .min(0)
      .describe('How many items this user can see that match, on all pages'),
  });
}
