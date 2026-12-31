import { randomUUID } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DatabaseError, toSafeError } from './errors.ts';
import type * as postgresSchema from './schema/postgres.ts';

/**
 * The part of Drizzle that behaves the same on both databases. `transaction` isn't in it: the SQLite
 * one can't wait for anything asynchronous.
 */
export type Queries = Pick<NodePgDatabase, 'select' | 'insert' | 'update' | 'delete'>;
export type Tables = typeof postgresSchema;

/** Includes the password hash, so never send it as it is. */
export type User = Tables['users']['$inferSelect'];
export type NewUser = Omit<Tables['users']['$inferInsert'], 'id' | 'createdAt'>;
export type Identity = Tables['identities']['$inferSelect'];
export type Session = Tables['sessions']['$inferSelect'];

type Failure<Code extends string> = { ok: false; error: Code };
export type UserTaken = Failure<'username_taken' | 'email_taken'>;

/** Runs a query. Every query goes through here, so that no error carries its values. */
async function run<T>(query: PromiseLike<T>): Promise<T> {
  try {
    return await query;
  } catch (error) {
    throw toSafeError(error);
  }
}

/** Turns a broken constraint that the caller can act on into a result. */
async function orFailure<T, Code extends string>(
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

const userTaken = {
  users_username_unique: 'username_taken',
  users_email_unique: 'email_taken',
} as const;

const isEmailTaken = (outcome: unknown) =>
  (outcome as Partial<UserTaken> | undefined)?.error === 'email_taken';

/**
 * Usernames and emails are kept in lower case. `lower()` in the unique indexes isn't enough by
 * itself, because SQLite's only knows A to Z. An empty email is no email, or only one user could
 * leave it empty.
 */
function inLowerCase<T extends Partial<NewUser>>(values: T): T {
  const { username, email } = values;
  return {
    ...values,
    ...(username !== undefined && { username: username.toLowerCase() }),
    ...(email !== undefined && { email: email?.toLowerCase() || null }),
  };
}

const now = () => new Date().toISOString();

export function createRepositories(db: Queries, { users, identities, sessions, settings }: Tables) {
  async function findUser(id: string): Promise<User | undefined> {
    const [user] = await run(db.select().from(users).where(eq(users.id, id)));
    return user;
  }

  /** Ignores upper and lower case. */
  async function findByUsername(username: string): Promise<User | undefined> {
    const [user] = await run(
      db.select().from(users).where(eq(users.username, username.toLowerCase())),
    );
    return user;
  }

  /**
   * When the username and the email are both taken, the databases differ in which one they report.
   * Always make it the username.
   */
  async function orTaken<T>(
    result: Promise<T>,
    username: string | undefined,
    ownId?: string,
  ): Promise<T | UserTaken> {
    const outcome = await orFailure(result, userTaken);
    if (username !== undefined && isEmailTaken(outcome)) {
      const holder = await findByUsername(username);
      if (holder && holder.id !== ownId) return { ok: false, error: 'username_taken' };
    }
    return outcome;
  }

  return {
    users: {
      create(values: NewUser): Promise<{ ok: true; user: User } | UserTaken> {
        const user = { ...inLowerCase(values), id: randomUUID(), createdAt: now() };
        const insert = async () => {
          const [created] = await run(db.insert(users).values(user).returning());
          return { ok: true as const, user: created as User };
        };
        return orTaken(insert(), values.username);
      },

      find: findUser,

      findByUsername,

      list(): Promise<User[]> {
        return run(db.select().from(users).orderBy(users.username));
      },

      update(
        id: string,
        changes: Partial<NewUser>,
      ): Promise<{ ok: true; user: User } | UserTaken | Failure<'not_found'>> {
        const update = async () => {
          // Drizzle refuses an update that sets nothing, such as a form saved without changes.
          const isEmpty = Object.values(changes).every((value) => value === undefined);
          const [user] = isEmpty
            ? [await findUser(id)]
            : await run(
                db.update(users).set(inLowerCase(changes)).where(eq(users.id, id)).returning(),
              );
          return user
            ? { ok: true as const, user }
            : { ok: false as const, error: 'not_found' as const };
        };
        return orTaken(update(), changes.username, id);
      },

      /** Also deletes the user's identities and sessions. */
      async delete(id: string): Promise<void> {
        await run(db.delete(users).where(eq(users.id, id)));
      },
    },

    identities: {
      create(
        values: Pick<Identity, 'userId' | 'issuer' | 'subject'>,
      ): Promise<{ ok: true; identity: Identity } | Failure<'identity_taken'>> {
        const identity = { ...values, id: randomUUID(), createdAt: now() };
        const insert = async () => {
          await run(db.insert(identities).values(identity));
          return { ok: true as const, identity };
        };
        return orFailure(insert(), { identities_issuer_subject_unique: 'identity_taken' });
      },

      async find(issuer: string, subject: string): Promise<Identity | undefined> {
        const [identity] = await run(
          db
            .select()
            .from(identities)
            .where(and(eq(identities.issuer, issuer), eq(identities.subject, subject))),
        );
        return identity;
      },
    },

    sessions: {
      async create(values: Omit<Session, 'createdAt'>): Promise<Session> {
        const session = { ...values, createdAt: now() };
        await run(db.insert(sessions).values(session));
        return session;
      },

      /** Never returns a session that has expired. */
      async find(tokenHash: string): Promise<Session | undefined> {
        const [session] = await run(
          db
            .select()
            .from(sessions)
            .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now()))),
        );
        return session;
      },

      async delete(tokenHash: string): Promise<void> {
        await run(db.delete(sessions).where(eq(sessions.tokenHash, tokenHash)));
      },
    },

    settings: {
      async get(key: string): Promise<string | undefined> {
        const [setting] = await run(db.select().from(settings).where(eq(settings.key, key)));
        return setting?.value;
      },

      async set(key: string, value: string): Promise<void> {
        await run(
          db
            .insert(settings)
            .values({ key, value })
            .onConflictDoUpdate({ target: settings.key, set: { value } }),
        );
      },
    },
  };
}

export type Repositories = ReturnType<typeof createRepositories>;

/** The repositories, and the connection behind them. */
export interface Database extends Repositories {
  close(): Promise<void>;
}
