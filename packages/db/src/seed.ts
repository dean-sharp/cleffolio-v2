import { existsSync } from 'node:fs';
import BetterSqlite3 from 'better-sqlite3';
import pg from 'pg';
import { DatabaseStartupError, toSafeError } from './errors.ts';
import { openDatabase, type DatabaseConfig } from './index.ts';
import type { NewUser, User } from './repositories.ts';

/** `example.com` is reserved for examples, so no real person has these addresses. */
export const sampleUsers = [
  { username: 'sample-admin', email: 'sample-admin@example.com', role: 'admin', status: 'active' },
  { username: 'sample-anna', email: 'sample-anna@example.com', role: 'user', status: 'active' },
  { username: 'sample-ben', email: 'sample-ben@example.com', role: 'user', status: 'active' },
] as const satisfies NewUser[];

type ExistingUser = Pick<User, 'username' | 'email'>;

// Only these columns, because the table may be from an older version of the app.
const selectUsers = 'SELECT username, email FROM users';

function readSqliteUsers(file: string): ExistingUser[] {
  if (!existsSync(file)) return [];
  const client = new BetterSqlite3(file, { readonly: true });
  try {
    const table = client.prepare("SELECT 1 FROM sqlite_master WHERE name = 'users'").get();
    return table ? client.prepare<[], ExistingUser>(selectUsers).all() : [];
  } finally {
    client.close();
  }
}

async function readPostgresUsers(connectionString: string): Promise<ExistingUser[]> {
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 });
  try {
    await client.connect();
    const { rows } = await client.query<{ found: boolean }>(
      "SELECT to_regclass('users') IS NOT NULL AS found",
    );
    return rows[0]?.found ? (await client.query<ExistingUser>(selectUsers)).rows : [];
  } finally {
    await client.end();
  }
}

/** Reads the users without `openDatabase`, which would update the database first. */
async function readUsers(config: DatabaseConfig): Promise<ExistingUser[]> {
  try {
    return config.type === 'sqlite'
      ? readSqliteUsers(config.file)
      : await readPostgresUsers(config.connectionString);
  } catch (error) {
    throw new DatabaseStartupError(
      `Can't read the users in the database: ${toSafeError(error).message}. It has not been changed.`,
    );
  }
}

/**
 * Adds the sample users that aren't there yet, and returns their usernames. All of them get a new
 * password, including the ones already there, so that one password works for everyone. If the
 * database has any other user, it may be one that people use, so it is left as it is, without even
 * being updated.
 */
export async function seedUsers(
  config: DatabaseConfig,
  /** Hashes the password they get. Called for each of them, so that no two share a salt. */
  hashPassword: () => Promise<string>,
): Promise<{ ok: true; added: string[] } | { ok: false; error: 'has_real_users' }> {
  const existing = await readUsers(config);
  const isSample = ({ username, email }: ExistingUser) =>
    sampleUsers.some((sample) => sample.username === username && sample.email === email);
  if (!existing.every(isSample)) return { ok: false, error: 'has_real_users' };

  const database = await openDatabase(config);
  try {
    const added: string[] = [];
    for (const sample of sampleUsers) {
      const passwordHash = await hashPassword();
      const user = await database.users.findByUsername(sample.username);
      const result = user
        ? await database.users.update(user.id, { passwordHash })
        : await database.users.create({ ...sample, passwordHash });
      if (!result.ok) throw new Error(`Can't add ${sample.username}: ${result.error}`);
      if (user) {
        await database.sessions.deleteForUser(user.id);
      } else {
        added.push(sample.username);
      }
    }
    return { ok: true, added };
  } finally {
    await database.close();
  }
}
