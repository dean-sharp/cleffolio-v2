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
  search: { max: 200 },
} as const;

/**
 * Whether anything in the text can be seen. Zero-width characters can't, but they aren't refused
 * elsewhere in a text, because some scripts and emoji need them.
 */
const isVisible = (text: string) => /[^\s\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u.test(text);

/** What a rule's limit counts depends on the reason: characters, minutes, hours or stars. */
const limitReasons = [
  'too_short',
  'too_long',
  'practice_too_short',
  'practice_too_long',
  'rating_too_low',
  'rating_too_high',
] as const;
const otherReasons = [
  'empty',
  'has_line_breaks',
  'has_control_characters',
  'not_username_characters',
  'not_an_email_address',
  'not_whole_seconds',
  'not_a_whole_rating',
] as const;

/**
 * Which rule a value breaks. An app has its own message for each reason, in the language it is in. The
 * messages of the schemas are for developers.
 */
export type FieldProblem =
  | { reason: (typeof limitReasons)[number]; limit: number }
  | { reason: (typeof otherReasons)[number] };

/** The rule that an issue from one of the schemas below is about. Undefined for any other issue. */
export function fieldProblemOf(issue: z.core.$ZodIssue): FieldProblem | undefined {
  if (issue.code !== 'custom') return undefined;
  const { reason, limit }: { reason?: unknown; limit?: unknown } = issue.params ?? {};
  const limited = limitReasons.find((known) => known === reason);
  if (limited && typeof limit === 'number') return { reason: limited, limit };
  const other = otherReasons.find((known) => known === reason);
  return other && { reason: other };
}

/** What `refine` needs to say which rule was broken. */
const broken = (params: FieldProblem, error: string) => ({ params, error });

const lengthOf = (text: string) => Array.from(text).length;

/** Text that may only match a pattern. */
interface Pattern {
  allowed: RegExp;
  problem: FieldProblem;
  message: string;
}

/**
 * `min` is 1 unless given, because `optionalField` handles text that may be left empty. The rules are
 * refinements, because Zod's own checks can't name a reason, so the limits are given again for OpenAPI.
 */
function trimmedText(
  lines: Pattern,
  { min = 1, max }: { min?: number; max: number },
  pattern?: Pattern,
) {
  const empty = broken({ reason: 'empty' }, 'Must not be empty');
  const tooShort =
    min === 1
      ? empty
      : broken({ reason: 'too_short', limit: min }, `Must be at least ${String(min)} characters`);
  const text = z
    .string()
    // Before trimming, which would quietly remove a line break at either end.
    .refine((value) => lines.allowed.test(value), broken(lines.problem, lines.message))
    .trim()
    .refine((value) => lengthOf(value) >= min, tooShort)
    .refine(
      (value) => lengthOf(value) <= max,
      broken(
        { reason: 'too_long', limit: max },
        `Must be ${max.toLocaleString('en-GB')} characters or fewer`,
      ),
    )
    // `min` has already refused text with nothing in it.
    .refine((value) => value === '' || isVisible(value), empty);
  const limits = { minLength: min, maxLength: max };
  if (!pattern) return text.meta({ ...limits, pattern: lines.allowed.source });
  return text
    .refine((value) => pattern.allowed.test(value), broken(pattern.problem, pattern.message))
    .meta({
      ...limits,
      allOf: [{ pattern: lines.allowed.source }, { pattern: pattern.allowed.source }],
    });
}

const oneLine: Pattern = {
  allowed: /^[^\p{Cc}\p{Zl}\p{Zp}]*$/u,
  problem: { reason: 'has_line_breaks' },
  message: 'Must not contain line breaks or control characters',
};

const manyLines: Pattern = {
  allowed: /^[\P{Cc}\n\r\t]*$/u,
  problem: { reason: 'has_control_characters' },
  message: 'Must not contain control characters other than line breaks and tabs',
};

const singleLine = (limits: { min?: number; max: number }, pattern?: Pattern) =>
  trimmedText(oneLine, limits, pattern);

/** A whole number, with limits that OpenAPI is told about. */
function wholeNumber(
  { min, max }: { min: number; max: number },
  rules: Record<'whole' | 'min' | 'max', ReturnType<typeof broken>>,
) {
  return z
    .number()
    .refine(Number.isInteger, rules.whole)
    .refine((value) => value >= min, rules.min)
    .refine((value) => value <= max, rules.max)
    .meta({ type: 'integer', minimum: min, maximum: max });
}

// Zod's own pattern refuses accented letters and other scripts. This one takes them on both sides of
// the @, and needs a dot in the domain. It refuses invisible characters, which could make two
// addresses look the same.
const emailAddress =
  /^(?!.*[\p{Cf}\p{Default_Ignorable_Code_Point}])[^\s@"(),:;<>[\]\\.]+(?:\.[^\s@"(),:;<>[\]\\.]+)*@(?:[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?\.)+[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])$/u;

/** One schema for each kind of field. Wrap one in `optionalField` when it may be left empty. */
export const field = {
  /** Given back in lower case, because upper and lower case are treated as the same. */
  username: singleLine(fieldLimits.username, {
    allowed: /^[A-Za-z0-9._-]*$/,
    problem: { reason: 'not_username_characters' },
    message: 'Must contain only letters a to z, numbers, ".", "_" and "-"',
  }).toLowerCase(),
  /** The name other people see. */
  displayName: singleLine(fieldLimits.displayName),
  email: singleLine(fieldLimits.email, {
    allowed: emailAddress,
    problem: { reason: 'not_an_email_address' },
    message: 'Must be a valid email address',
  })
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
  notes: trimmedText(manyLines, fieldLimits.notes),
  /** How long someone practised, in whole seconds. */
  practiceSeconds: wholeNumber(fieldLimits.practiceSeconds, {
    whole: broken({ reason: 'not_whole_seconds' }, 'Must be a whole number of seconds'),
    min: broken(
      { reason: 'practice_too_short', limit: fieldLimits.practiceSeconds.min / 60 },
      'Must be at least 1 minute',
    ),
    max: broken(
      { reason: 'practice_too_long', limit: fieldLimits.practiceSeconds.max / 3600 },
      'Must be 24 hours or less',
    ),
  }),
  /** A star rating. */
  rating: wholeNumber(fieldLimits.rating, {
    whole: broken({ reason: 'not_a_whole_rating' }, 'Must be a whole number'),
    min: broken(
      { reason: 'rating_too_low', limit: fieldLimits.rating.min },
      `Must be at least ${String(fieldLimits.rating.min)}`,
    ),
    max: broken(
      { reason: 'rating_too_high', limit: fieldLimits.rating.max },
      `Must be ${String(fieldLimits.rating.max)} or less`,
    ),
  }),
  /**
   * What someone types to search. As long as a title, so that any title can be pasted in. Each word
   * makes the database query larger, and SQLite refuses one that is too large.
   */
  search: singleLine(fieldLimits.search),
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

/**
 * Text in a query string that may be left empty. Text with nothing visible in it is the same as none.
 * Unlike `optionalField` it never takes or gives `null`, which the generated client would send as the
 * word "null".
 */
export function optionalQueryText(schema: z.ZodType<string, string>) {
  return z
    .preprocess(
      (value: string | undefined) =>
        typeof value === 'string' && !isVisible(value) ? undefined : value,
      schema.optional(),
    )
    .optional();
}
