import { getTableColumns, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { PgTable } from 'drizzle-orm/pg-core';
import { DatabaseError, toSafeError } from './errors.ts';
import type * as postgresSchema from './schema/postgres.ts';

/**
 * The part of Drizzle that behaves the same on both databases. `transaction` isn't in it: the SQLite
 * one can't wait for anything asynchronous.
 */
export type Queries = Pick<NodePgDatabase, 'select' | 'insert' | 'update' | 'delete'>;
export type Tables = typeof postgresSchema;

/**
 * Runs statements in order, all or none of them, with no other change to the users until they have
 * finished. Each has to end in `returning`, and the result has the rows of each. They are all given at
 * once, because SQLite's transactions can't wait for code between them.
 */
export type WithUsersLocked = <const T extends readonly PromiseLike<unknown[]>[]>(
  statements: (db: Queries) => T,
) => Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }>;

export type Failure<Code extends string> = { ok: false; error: Code };

/** Runs a query. Every query goes through here, so that no error carries its values. */
export async function run<T>(query: PromiseLike<T>): Promise<T> {
  try {
    return await query;
  } catch (error) {
    throw toSafeError(error);
  }
}

/** Turns a broken constraint that the caller can act on into a result. */
export async function orFailure<T, Code extends string>(
  result: Promise<T>,
  codes: Record<string, Code>,
): Promise<T | Failure<Code>> {
  try {
    return await result;
  } catch (error) {
    const code = error instanceof DatabaseError && error.constraint && codes[error.constraint];
    if (!code) throw error;
    return { ok: false, error: code };
  }
}

export const now = () => new Date().toISOString();

/**
 * For `insert … select`: the row, but only if the condition is true. It has a value for every column,
 * in the table's order.
 */
export function rowIf<Table extends PgTable>(
  table: Table,
  values: Table['$inferInsert'],
  condition: SQL,
): SQL {
  const row: Record<string, unknown> = values;
  const columns = Object.entries(getTableColumns(table)).map(
    ([name, column]) => sql`${sql.param(row[name] ?? column.default ?? null, column)}`,
  );
  return sql`select ${sql.join(columns, sql`, `)} where ${condition}`;
}
