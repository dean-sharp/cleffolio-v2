import BetterSqlite3 from 'better-sqlite3';
import { DrizzleQueryError } from 'drizzle-orm';
import pg from 'pg';

/**
 * A query that the database refused. Its message is safe to log, unlike the error it replaces: that
 * one lists the values in the query, which can be email addresses and password hashes. So the
 * original isn't kept as the `cause` either.
 */
export class DatabaseError extends Error {
  override readonly name = 'DatabaseError';
  /** The constraint that was broken, such as `users_email_unique`. */
  readonly constraint: string | undefined;

  constructor(message: string, constraint?: string) {
    super(message);
    this.constraint = constraint;
  }
}

/** The database couldn't be opened or brought up to date. The message is for whoever runs the app. */
export class DatabaseStartupError extends Error {
  override readonly name = 'DatabaseStartupError';
}

/**
 * SQLite names the index only when it is on an expression. Otherwise it lists the columns, as in
 * `identities.issuer, identities.subject`, so build the name the schemas use from those.
 */
function sqliteConstraint(message: string): string | undefined {
  const [, index, columns] =
    /^UNIQUE constraint failed: (?:index '(.+)'|(.+))$/.exec(message) ?? [];
  if (index) return index;
  if (!columns) return undefined;
  const parts = columns.split(', ').map((column) => column.split('.'));
  return [parts[0]?.[0], ...parts.map(([, column]) => column), 'unique'].join('_');
}

export function toSafeError(error: unknown): Error {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  if (cause instanceof BetterSqlite3.SqliteError) {
    return new DatabaseError(cause.message, sqliteConstraint(cause.message));
  }
  if (cause instanceof pg.DatabaseError) {
    // Class 22 is "data exception". Its messages quote the value.
    const message = cause.code?.startsWith('22') ? 'Invalid value' : cause.message;
    return new DatabaseError(`${message} (${cause.code ?? 'no code'})`, cause.constraint);
  }
  if (cause instanceof Error) {
    // A refused connection has only a code when several addresses were tried.
    const { code } = cause as NodeJS.ErrnoException;
    return cause.message ? cause : new DatabaseError(code ?? cause.name);
  }
  return new DatabaseError('Unknown database error');
}
