import { DrizzleQueryError } from 'drizzle-orm';
import pg from 'pg';
import { expect, test } from 'vitest';
import { toSafeError } from './errors.ts';

function postgresError(code: string, message: string): pg.DatabaseError {
  const error = new pg.DatabaseError(message, message.length, 'error');
  error.code = code;
  return error;
}

test('a PostgreSQL message that quotes the value is replaced', () => {
  const cause = postgresError('22P02', 'invalid input syntax for type integer: "a secret"');
  const error = toSafeError(new DrizzleQueryError('SELECT $1', ['a secret'], cause));

  expect(error.message).toBe('Invalid value (22P02)');
  expect(error.cause).toBeUndefined();
});

test('any other PostgreSQL message is kept', () => {
  const error = toSafeError(postgresError('42P01', 'relation "missing" does not exist'));
  expect(error.message).toBe('relation "missing" does not exist (42P01)');
});
