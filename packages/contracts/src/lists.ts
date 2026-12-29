import { z } from 'zod';

export const sortOrder = z.enum(['asc', 'desc']);

/**
 * A whole number in a query string, where every value arrives as text. `z.coerce.number()` would
 * also take an empty string, `0x10` and `1e1`, which the OpenAPI document doesn't allow.
 */
function wholeNumber(schema: z.ZodNumber, defaultValue: number) {
  return z.preprocess(
    (value) => (typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value),
    // Inside, because a default around `preprocess` is left out of the OpenAPI document.
    schema.int().default(defaultValue),
  );
}

/**
 * The query string of a route that returns a list. Add filters with `.extend()`.
 */
export function listQuery<const Fields extends readonly [string, ...string[]]>(
  sortFields: Fields,
  defaults: { sort: NoInfer<Fields[number]>; order: z.infer<typeof sortOrder> },
) {
  return z.object({
    limit: wholeNumber(z.number().min(1).max(100), 50),
    offset: wholeNumber(z.number().min(0), 0),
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
