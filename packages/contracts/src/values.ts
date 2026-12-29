import { z } from 'zod';

/**
 * A UUID, as `crypto.randomUUID()` makes it. Lower case only, so that comparing two IDs as text is
 * always right.
 */
export const id = z
  .string()
  .regex(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, 'Must be a lower-case UUID')
  .meta({ format: 'uuid' });

/**
 * A moment in time, in UTC, exactly as `Date.prototype.toISOString()` writes it. One fixed format
 * means that sorting the text sorts the times.
 */
export const timestamp = z.iso.datetime({ precision: 3 });

/** A day with no time or time zone, such as `2026-12-29`. */
export const calendarDate = z.iso.date();
