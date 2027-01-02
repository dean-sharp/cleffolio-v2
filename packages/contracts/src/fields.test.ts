import swagger from '@fastify/swagger';
import Fastify from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { describe, expect, expectTypeOf, test } from 'vitest';
import { z } from 'zod';
import { field, fieldLimits, fieldProblemOf, optionalField } from './fields.ts';

const messages = (schema: z.ZodType, value: unknown) =>
  schema.safeParse(value).error?.issues.map((issue) => issue.message) ?? [];

const problems = (schema: z.ZodType, value: unknown) =>
  schema.safeParse(value).error?.issues.map(fieldProblemOf);

const singleLine = {
  displayName: field.displayName,
  title: field.title,
  credit: field.credit,
  editionName: field.editionName,
  label: field.label,
  listItemName: field.listItemName,
  savedSearchName: field.savedSearchName,
  pages: field.pages,
  search: field.search,
};
const freeText = { ...singleLine, notes: field.notes };

// Written out, so that a changed limit fails here until the spec's table is changed too.
describe.each([
  ['displayName', 50, '50'],
  ['title', 200, '200'],
  ['credit', 200, '200'],
  ['editionName', 100, '100'],
  ['label', 100, '100'],
  ['listItemName', 50, '50'],
  ['savedSearchName', 100, '100'],
  ['pages', 50, '50'],
  ['search', 200, '200'],
  ['notes', 5000, '5,000'],
] as const)('%s', (name, max, written) => {
  const schema = freeText[name];

  test(`takes 1 to ${written} characters`, () => {
    for (const length of [1, 2, max - 1, max]) {
      expect(schema.parse('x'.repeat(length))).toHaveLength(length);
    }
    expect(messages(schema, '')).toEqual(['Must not be empty']);
    expect(messages(schema, 'x'.repeat(max + 1))).toEqual([
      `Must be ${written} characters or fewer`,
    ]);
    expect(fieldLimits[name].max).toBe(max);
  });

  test('removes spaces at each end before checking the length', () => {
    expect(schema.parse(`  ${'x'.repeat(max)}  `)).toBe('x'.repeat(max));
    expect(messages(schema, '   ')).toEqual(['Must not be empty']);
  });

  test('takes any script and musical symbols, each counted as one character', () => {
    for (const text of ['Dvořák: Příležitost', '春の海', 'Прелюдия', 'نهاوند', 'B♭ / F♯ 𝄞']) {
      expect(schema.parse(text)).toBe(text);
    }
    expect(schema.safeParse('𝄞'.repeat(max)).success).toBe(true);
    expect(schema.safeParse('𝄞'.repeat(max + 1)).success).toBe(false);
  });
});

test.each(Object.entries(singleLine))(
  '%s refuses line breaks and control characters',
  (_, schema) => {
    for (const character of ['\n', '\r', '\t', '\0', '\u001b', '\u007f', '\u0085', '\u2028']) {
      for (const text of [`a${character}b`, `a${character}`]) {
        expect(messages(schema, text), JSON.stringify(text)).toEqual([
          'Must not contain line breaks or control characters',
        ]);
      }
    }
  },
);

test('notes take line breaks and tabs, but no other control characters', () => {
  const text = 'Slowly:\n\tbars 1–16\r\nthen repeat';
  expect(field.notes.parse(text)).toBe(text);
  for (const character of ['\0', '\b', '\u001b', '\u007f', '\u0085']) {
    expect(messages(field.notes, `a${character}b`), JSON.stringify(character)).toEqual([
      'Must not contain control characters other than line breaks and tabs',
    ]);
  }
});

test('a username is 3 to 32 of the allowed characters, in lower case', () => {
  for (const length of [3, 4, 31, 32]) {
    expect(field.username.safeParse('a'.repeat(length)).success, String(length)).toBe(true);
  }
  expect(messages(field.username, 'ab')).toEqual(['Must be at least 3 characters']);
  expect(messages(field.username, 'a'.repeat(33))).toEqual(['Must be 32 characters or fewer']);
  expect(field.username.parse(' Anna.B_2-x ')).toBe('anna.b_2-x');
  // The last one is the Kelvin sign, which becomes an ordinary k in lower case.
  for (const text of ['zoë', 'an na', 'anna@home', 'анна', 'B♭♭', 'anna\n', '\u212Aate']) {
    expect(field.username.safeParse(text).success, text).toBe(false);
  }
  expect(fieldLimits.username).toEqual({ min: 3, max: 32 });
});

test('an email is a valid address of up to 254 characters', () => {
  const ofLength = (length: number) => `${'a'.repeat(length - '@example.com'.length)}@example.com`;
  for (const text of [
    'anna@example.com',
    "o'brien+music@mail.example.co.uk",
    'zoë@example.com',
    '用户@例子.公司',
    ofLength(253),
    ofLength(254),
  ]) {
    expect(field.email.parse(` ${text} `)).toBe(text);
  }
  expect(messages(field.email, ofLength(255))).toEqual(['Must be 254 characters or fewer']);
  for (const text of [
    'anna',
    'anna@',
    '@example.com',
    'anna@example',
    'anna@example..com',
    'anna@-example.com',
    'an na@example.com',
    'a..b@example.com',
    'Anna <anna@example.com>',
    'anna@example.com,bob@example.com',
    'anna\u200b@example.com',
    'anna@exam\u3164ple.com',
  ]) {
    expect(messages(field.email, text), text).toEqual(['Must be a valid email address']);
  }
  expect(field.email.safeParse('anna@example.com\nBcc: bob@example.com').success).toBe(false);
  expect(fieldLimits.email.max).toBe(254);
});

test('practice lasts from 1 minute to 24 hours', () => {
  for (const seconds of [60, 61, 86_399, 86_400]) {
    expect(field.practiceSeconds.parse(seconds)).toBe(seconds);
  }
  expect(messages(field.practiceSeconds, 59)).toEqual(['Must be at least 1 minute']);
  expect(messages(field.practiceSeconds, 86_401)).toEqual(['Must be 24 hours or less']);
  expect(messages(field.practiceSeconds, 60.5)).toEqual(['Must be a whole number of seconds']);
});

test('a rating is a whole number from 1 to 5', () => {
  for (const stars of [1, 2, 4, 5]) expect(field.rating.parse(stars)).toBe(stars);
  expect(messages(field.rating, 0)).toEqual(['Must be at least 1']);
  expect(messages(field.rating, 6)).toEqual(['Must be 5 or less']);
  expect(messages(field.rating, 4.5)).toEqual(['Must be a whole number']);
  expect(field.rating.safeParse('5').success).toBe(false);
});

test.each([
  [field.title, ' ', { reason: 'empty' }],
  [field.title, '\u200b', { reason: 'empty' }],
  [field.username, 'ab', { reason: 'too_short', limit: 3 }],
  [field.notes, 'x'.repeat(5001), { reason: 'too_long', limit: 5000 }],
  [field.title, 'a\nb', { reason: 'has_line_breaks' }],
  [field.notes, 'a\0b', { reason: 'has_control_characters' }],
  [field.username, 'zoë', { reason: 'not_username_characters' }],
  [field.email, 'anna', { reason: 'not_an_email_address' }],
  [optionalField(field.email), 'anna', { reason: 'not_an_email_address' }],
  [field.practiceSeconds, 60.5, { reason: 'not_whole_seconds' }],
  [field.practiceSeconds, 59, { reason: 'practice_too_short', limit: 1 }],
  [field.practiceSeconds, 86_401, { reason: 'practice_too_long', limit: 24 }],
  [field.rating, 4.5, { reason: 'not_a_whole_rating' }],
  [field.rating, 0, { reason: 'rating_too_low', limit: 1 }],
  [field.rating, 6, { reason: 'rating_too_high', limit: 5 }],
])('a broken rule has a reason for an app to word itself (%#)', (schema, value, problem) => {
  expect(problems(schema, value)).toEqual([problem]);
});

test('an issue that isn’t about a field’s rule has no reason', () => {
  expect(problems(field.title, 5)).toEqual([undefined]);
  const other = z.string().refine(() => false, { params: { reason: 'made_up' } });
  expect(problems(other, '')).toEqual([undefined]);
});

describe('an optional field', () => {
  const piece = z.object({
    title: field.title,
    composer: optionalField(field.credit),
    rating: optionalField(field.rating),
  });

  test('is not set when it is empty, and left out when it is missing', () => {
    expect(piece.parse({ title: 'Scales', composer: '', rating: '' })).toEqual({
      title: 'Scales',
      composer: null,
      rating: null,
    });
    expect(piece.parse({ title: 'Scales', composer: '   ' }).composer).toBeNull();
    expect(piece.parse({ title: 'Scales', composer: null }).composer).toBeNull();
    expect(piece.parse({ title: 'Scales' })).toStrictEqual({ title: 'Scales' });
  });

  test('is not set when nothing in it can be seen', () => {
    for (const composer of ['\n', '\t', '\u2028', '\u200b']) {
      expect(piece.parse({ title: 'Scales', composer }).composer).toBeNull();
    }
    expect(piece.safeParse({ title: 'Scales', composer: 'a\n' }).success).toBe(false);
    expect(piece.safeParse({ title: 'Scales', composer: '\0' }).success).toBe(false);
  });

  test('is checked like any other when it has a value', () => {
    expect(piece.parse({ title: 'Scales', composer: ' Czerny ' }).composer).toBe('Czerny');
    expect(messages(piece, { title: 'Scales', composer: 'x'.repeat(201) })).toEqual([
      'Must be 200 characters or fewer',
    ]);
  });

  test('has a type that says so', () => {
    expectTypeOf<z.input<typeof piece>>().toEqualTypeOf<{
      title: string;
      composer?: string | null | undefined;
      rating?: number | '' | null | undefined;
    }>();
    expectTypeOf<z.infer<typeof piece>>().toEqualTypeOf<{
      title: string;
      composer?: string | null | undefined;
      rating?: number | null | undefined;
    }>();
  });
});

test('text of only invisible characters is empty, but they are allowed within text', () => {
  for (const text of ['\u200b', ' \u200d ', '\u2060\ufeff', '\u3164', '\u2800']) {
    expect(messages(field.title, text), JSON.stringify(text)).toEqual(['Must not be empty']);
  }
  for (const text of ['می\u200cخواهم', '👩\u200d🎤']) expect(field.title.parse(text)).toBe(text);
});

async function buildServer() {
  const server = Fastify().withTypeProvider<ZodTypeProvider>();
  server.setValidatorCompiler(validatorCompiler);
  server.setSerializerCompiler(serializerCompiler);
  await server.register(swagger, {
    openapi: { openapi: '3.1.0', info: { title: 'Example', version: '1' } },
    transform: jsonSchemaTransform,
  });
  return server;
}

test('a field may be optional in a request, and null in the response', async () => {
  const server = await buildServer();
  server.post(
    '/pieces',
    {
      schema: {
        body: z.object({
          composer: optionalField(field.credit),
          rating: optionalField(field.rating),
        }),
        response: {
          200: z.object({ composer: field.credit.nullable(), rating: field.rating.nullable() }),
        },
      },
    },
    ({ body }) => ({ composer: body.composer ?? null, rating: body.rating ?? null }),
  );
  const send = async (payload: object) => {
    const response = await server.inject({ method: 'POST', url: '/pieces', payload });
    return { status: response.statusCode, body: response.json<unknown>() };
  };

  const set = { composer: 'Dvořák', rating: 4 };
  const notSet = { composer: null, rating: null };
  expect(await send(set)).toEqual({ status: 200, body: set });
  expect(await send(notSet)).toEqual({ status: 200, body: notSet });
  expect(await send({ composer: '  ', rating: '' })).toEqual({ status: 200, body: notSet });
  expect(await send({})).toEqual({ status: 200, body: notSet });
});

test('the limits are in the OpenAPI document', async () => {
  const server = await buildServer();
  const body = z.object({ ...field, composer: optionalField(field.credit) });
  server.post('/fields', { schema: { body } }, () => null);
  await server.ready();

  const text = (max: number, min = 1) => ({ type: 'string', minLength: min, maxLength: max });
  expect(server.swagger().paths?.['/fields']?.post).toMatchObject({
    requestBody: {
      content: {
        'application/json': {
          schema: {
            required: Object.keys(field),
            properties: {
              username: text(32, 3),
              displayName: text(50),
              email: { ...text(254), format: 'idn-email' },
              title: text(200),
              credit: text(200),
              editionName: text(100),
              label: text(100),
              listItemName: text(50),
              savedSearchName: text(100),
              pages: text(50),
              notes: text(5000),
              practiceSeconds: { type: 'integer', minimum: 60, maximum: 86_400 },
              rating: { type: 'integer', minimum: 1, maximum: 5 },
              composer: { anyOf: [text(200), { type: 'null' }] },
            },
          },
        },
      },
    },
  });
});
