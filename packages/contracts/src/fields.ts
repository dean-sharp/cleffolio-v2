import { z } from 'zod';

/**
 * The limits in "Field limits" in `docs/spec/01-domain-model.md`, for the schemas below and for
 * forms. Text is counted in characters (Unicode code points), after spaces at each end are removed.
 */
export const fieldLimits = {
  username: { min: 3, max: 32 },
  displayName: { min: 1, max: 50 },
  email: { max: 254 },
  title: { min: 1, max: 200 },
  credit: { max: 200 },
  editionName: { min: 1, max: 100 },
  label: { max: 100 },
  listItemName: { min: 1, max: 50 },
  savedSearchName: { min: 1, max: 100 },
  pages: { max: 50 },
  notes: { max: 5000 },
  practiceSeconds: { min: 60, max: 24 * 60 * 60 },
  rating: { min: 1, max: 5 },
} as const;

/**
 * Whether anything in the text can be seen. Zero-width characters can't, but they aren't refused
 * elsewhere in a text, because some scripts and emoji need them.
 */
const isVisible = (text: string) => /[^\s\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u.test(text);

/** `min` is 1 unless given, because `optionalField` handles text that may be left empty. */
function trimmedText(
  allowed: RegExp,
  notAllowed: string,
  { min = 1, max }: { min?: number; max: number },
) {
  return (
    z
      .string()
      // Before trimming, which would quietly remove a line break at either end.
      .regex(allowed, notAllowed)
      .trim()
      .min(min, min === 1 ? 'Must not be empty' : `Must be at least ${String(min)} characters`)
      .max(max, `Must be ${max.toLocaleString('en-GB')} characters or fewer`)
      // `min` has already refused text with nothing in it.
      .refine((text) => text === '' || isVisible(text), 'Must not be empty')
  );
}

const singleLine = (limits: { min?: number; max: number }) =>
  trimmedText(
    /^[^\p{Cc}\p{Zl}\p{Zp}]*$/u,
    'Must not contain line breaks or control characters',
    limits,
  );

const multiLine = (limits: { min?: number; max: number }) =>
  trimmedText(
    /^[\P{Cc}\n\r\t]*$/u,
    'Must not contain control characters other than line breaks and tabs',
    limits,
  );

// Zod's own pattern refuses accented letters and other scripts. This one takes them on both sides of
// the @, and needs a dot in the domain. It refuses invisible characters, which could make two
// addresses look the same.
const emailAddress =
  /^(?!.*[\p{Cf}\p{Default_Ignorable_Code_Point}])[^\s@"(),:;<>[\]\\.]+(?:\.[^\s@"(),:;<>[\]\\.]+)*@(?:[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?\.)+[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])$/u;

/** One schema for each kind of field. Wrap one in `optionalField` when it may be left empty. */
export const field = {
  /** Given back in lower case, because upper and lower case are treated as the same. */
  username: singleLine(fieldLimits.username)
    .regex(/^[A-Za-z0-9._-]*$/, 'Must contain only letters a to z, numbers, ".", "_" and "-"')
    .toLowerCase(),
  /** The name other people see. */
  displayName: singleLine(fieldLimits.displayName),
  email: singleLine(fieldLimits.email)
    .regex(emailAddress, 'Must be a valid email address')
    // `email` would mean ASCII only.
    .meta({ format: 'idn-email' }),
  /** The title of a piece or book. */
  title: singleLine(fieldLimits.title),
  /** A composer, arranger, source, author, publisher or teacher. */
  credit: singleLine(fieldLimits.credit),
  editionName: singleLine(fieldLimits.editionName),
  /** A style, activity or section. */
  label: singleLine(fieldLimits.label),
  /** The name of a tag, instrument or difficulty level. */
  listItemName: singleLine(fieldLimits.listItemName),
  savedSearchName: singleLine(fieldLimits.savedSearchName),
  /** Pages as the user writes them, such as `22–25`. */
  pages: singleLine(fieldLimits.pages),
  /** A description or notes. */
  notes: multiLine(fieldLimits.notes),
  /** How long someone practised, in whole seconds. */
  practiceSeconds: z
    .number()
    .int('Must be a whole number of seconds')
    .min(fieldLimits.practiceSeconds.min, 'Must be at least 1 minute')
    .max(fieldLimits.practiceSeconds.max, 'Must be 24 hours or less'),
  /** A star rating. */
  rating: z
    .number()
    .int('Must be a whole number')
    .min(fieldLimits.rating.min, `Must be at least ${String(fieldLimits.rating.min)}`)
    .max(fieldLimits.rating.max, `Must be ${String(fieldLimits.rating.max)} or less`),
};

/**
 * A field in a request that may be left empty. Text with nothing visible in it becomes `null`,
 * meaning not set. A field that is missing stays `undefined`, so an update can tell "clear this" from
 * "leave it alone".
 *
 * Not for responses, which Fastify would fail to send. Use `.nullable()` there.
 */
export function optionalField<Schema extends z.ZodType>(schema: Schema) {
  return z
    .preprocess(
      (value: z.input<Schema> | '' | null) =>
        typeof value === 'string' && !isVisible(value) ? null : value,
      schema.nullable(),
    )
    .optional();
}
