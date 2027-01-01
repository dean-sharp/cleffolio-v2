import { randomUUID } from 'node:crypto';
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  isNull,
  lte,
  ne,
  sql,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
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

/** Includes the password hash, so never send it as it is. */
export type User = Tables['users']['$inferSelect'];
/** Without a display name, it starts as the username. */
export type NewUser = Omit<
  Tables['users']['$inferInsert'],
  'id' | 'createdAt' | 'displayName' | 'passwordChangedAt'
> & { displayName?: string };
export type UserStatus = User['status'];
export type UserWithIdentities = User & { identities: Identity[] };
export interface UserListQuery {
  limit: number;
  offset: number;
  sort: 'displayName' | 'username' | 'createdAt';
  order: 'asc' | 'desc';
  status?: UserStatus | undefined;
}
export type Identity = Tables['identities']['$inferSelect'];
/** An account at a provider, before it belongs to a user. */
export type NewIdentity = Pick<Identity, 'issuer' | 'subject'>;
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

const identityTaken = { identities_issuer_subject_unique: 'identity_taken' } as const;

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

/**
 * A new password is permanent unless the caller says otherwise, so that replacing a temporary one
 * can't leave its expiry behind.
 */
function withPasswordDates<T extends Partial<NewUser>>(values: T, at = now()) {
  if (values.passwordHash === undefined) return values;
  return {
    ...values,
    mustChangePassword: values.mustChangePassword ?? false,
    temporaryPasswordExpiresAt: values.temporaryPasswordExpiresAt ?? null,
    passwordChangedAt: values.passwordHash === null ? null : at,
  };
}

export function createRepositories(
  db: Queries,
  { users, identities, sessions, settings }: Tables,
  withUsersLocked: WithUsersLocked,
) {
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

  function toRow(values: NewUser) {
    const createdAt = now();
    return {
      ...withPasswordDates(inLowerCase(values), createdAt),
      displayName: values.displayName ?? values.username.toLowerCase(),
      id: randomUUID(),
      createdAt,
    };
  }

  /** Gives the user an identity, if the statement before this one created them. */
  const insertIdentity = (queries: Queries, userId: string, { issuer, subject }: NewIdentity) =>
    queries
      .insert(identities)
      .select(
        sql`select ${randomUUID()}, ${userId}, ${issuer}, ${subject}, ${now()}
          where exists (select 1 from ${users} where ${users.id} = ${userId})`,
      )
      .returning();

  async function findIdentity({ issuer, subject }: NewIdentity): Promise<Identity | undefined> {
    const [identity] = await run(
      db
        .select()
        .from(identities)
        .where(and(eq(identities.issuer, issuer), eq(identities.subject, subject))),
    );
    return identity;
  }

  /** For a change that would leave the app without an active admin if the user is the last one. */
  const isNotLastAdmin = (id: string) => sql`(
    ${users.role} <> 'admin' or ${users.status} <> 'active' or exists (
      select 1 from ${users} as other
      where other.id <> ${id} and other.role = 'admin' and other.status = 'active'
    )
  )`;

  /** Why a change to a user found nobody to change. */
  async function whyRefused(
    id: string,
    onlyIf: UserStatus | undefined,
  ): Promise<Failure<'not_found' | 'wrong_status' | 'last_admin'>> {
    const user = await findUser(id);
    if (!user) return { ok: false, error: 'not_found' };
    if (onlyIf && user.status !== onlyIf) return { ok: false, error: 'wrong_status' };
    return { ok: false, error: 'last_admin' };
  }

  return {
    users: {
      /** Whether there are any. Without one, the app has to be set up. */
      async any(): Promise<boolean> {
        const found = await run(db.select({ id: users.id }).from(users).limit(1));
        return found.length > 0;
      },

      /**
       * Creates the first user, as an active admin. Of several calls at the same moment, only one
       * succeeds. An identity is created with the user, or neither is.
       */
      async createFirst(
        values: Omit<NewUser, 'role' | 'status'>,
        identity?: NewIdentity,
      ): Promise<{ ok: true; user: User } | Failure<'has_users'>> {
        const newUser = toRow({
          ...values,
          role: 'admin',
          status: 'active',
        });
        const row: Record<string, unknown> = newUser;
        // `insert … select` takes a value for every column, in the table's order.
        const columns = Object.entries(getTableColumns(users)).map(([name, column]) => {
          return sql`${sql.param(row[name] ?? column.default ?? null, column)}`;
        });
        const [[user]] = await run(
          withUsersLocked((locked) => [
            locked
              .insert(users)
              .select(
                sql`select ${sql.join(columns, sql`, `)} where not exists (select 1 from ${users})`,
              )
              .returning(),
            ...(identity ? [insertIdentity(locked, newUser.id, identity)] : []),
          ]),
        );
        return user ? { ok: true, user } : { ok: false, error: 'has_users' };
      },

      /**
       * An identity is created with the user, or neither is. If the same person has just been created
       * by another request, the error is `identity_taken`, even though their email is taken as well.
       */
      async create(
        values: NewUser,
        identity?: NewIdentity,
      ): Promise<{ ok: true; user: User } | UserTaken | Failure<'identity_taken'>> {
        const user = toRow(values);
        const insert = async () => {
          const [[created]] = await run(
            withUsersLocked((locked) => [
              locked.insert(users).values(user).returning(),
              ...(identity ? [insertIdentity(locked, user.id, identity)] : []),
            ]),
          );
          return { ok: true as const, user: created as User };
        };
        const outcome = await orTaken(orFailure(insert(), identityTaken), values.username);
        if (!outcome.ok && identity && (await findIdentity(identity))) {
          return { ok: false, error: 'identity_taken' };
        }
        return outcome;
      },

      find: findUser,

      findByUsername,

      /** One page of the users, with how each can sign in, and how many there are on all pages. */
      async list({
        limit,
        offset,
        sort,
        order,
        status,
      }: UserListQuery): Promise<{ items: UserWithIdentities[]; total: number }> {
        const direction = order === 'asc' ? asc : desc;
        const matching = status && eq(users.status, status);
        // Without `lower`, SQLite would put every capital before every small letter.
        const by = sort === 'displayName' ? sql`lower(${users.displayName})` : users[sort];
        const found = await run(
          db
            .select()
            .from(users)
            .where(matching)
            .orderBy(direction(by), asc(users.id))
            .limit(limit)
            .offset(offset),
        );
        const [counted] = await run(db.select({ total: count() }).from(users).where(matching));
        const linked = await run(
          db
            .select()
            .from(identities)
            .where(
              inArray(
                identities.userId,
                found.map(({ id }) => id),
              ),
            ),
        );
        return {
          items: found.map((user) => ({
            ...user,
            identities: linked.filter(({ userId }) => userId === user.id),
          })),
          total: counted?.total ?? 0,
        };
      },

      /**
       * With `onlyIf`, changes the user only while they have that status. Never takes the role or the
       * access of the last active admin.
       */
      update(
        id: string,
        changes: Partial<NewUser>,
        onlyIf?: UserStatus,
      ): Promise<
        { ok: true; user: User } | UserTaken | Failure<'not_found' | 'wrong_status' | 'last_admin'>
      > {
        const removesAdmin =
          (changes.role !== undefined && changes.role !== 'admin') ||
          (changes.status !== undefined && changes.status !== 'active');
        const change = (queries: Queries) =>
          queries
            .update(users)
            .set(withPasswordDates(inLowerCase(changes)))
            .where(
              and(
                eq(users.id, id),
                onlyIf && eq(users.status, onlyIf),
                removesAdmin ? isNotLastAdmin(id) : undefined,
              ),
            )
            .returning();
        const update = async () => {
          // Drizzle refuses an update that sets nothing, such as a form saved without changes.
          if (Object.values(changes).every((value) => value === undefined)) {
            const user = await findUser(id);
            if (user && (!onlyIf || user.status === onlyIf)) return { ok: true as const, user };
            return whyRefused(id, onlyIf);
          }
          const [user] = removesAdmin
            ? (await run(withUsersLocked((locked) => [change(locked)])))[0]
            : await run(change(db));
          return user ? { ok: true as const, user } : whyRefused(id, onlyIf);
        };
        return orTaken(update(), changes.username, id);
      },

      /**
       * Replaces a password that was checked, unless it has been changed since. A `currentHash` of
       * null sets a first password, unless the user has one by now. Of several calls with the same
       * `currentHash` at the same moment, only one gives the user back.
       */
      async replacePassword(
        id: string,
        currentHash: string | null,
        passwordHash: string,
      ): Promise<User | undefined> {
        const [user] = await run(
          db
            .update(users)
            .set(withPasswordDates({ passwordHash }))
            .where(
              and(
                eq(users.id, id),
                currentHash === null
                  ? isNull(users.passwordHash)
                  : eq(users.passwordHash, currentHash),
              ),
            )
            .returning(),
        );
        return user;
      },

      /**
       * Also deletes the user's identities and sessions. With `onlyIf`, deletes the user only while
       * they have that status. Never deletes the last active admin.
       */
      async delete(
        id: string,
        onlyIf?: UserStatus,
      ): Promise<{ ok: true } | Failure<'not_found' | 'wrong_status' | 'last_admin'>> {
        const [deleted] = await run(
          withUsersLocked((locked) => [
            locked
              .delete(users)
              .where(and(eq(users.id, id), onlyIf && eq(users.status, onlyIf), isNotLastAdmin(id)))
              .returning({ id: users.id }),
          ]),
        );
        return deleted.length > 0 ? { ok: true } : whyRefused(id, onlyIf);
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
        return orFailure(insert(), identityTaken);
      },

      /**
       * Gives an identity to a user who has none, unless their password has changed since it was
       * checked. Of several calls for the same user at the same moment, only one succeeds.
       */
      async link(
        userId: string,
        currentHash: string,
        { issuer, subject }: NewIdentity,
      ): Promise<{ ok: true } | Failure<'identity_taken' | 'already_linked' | 'password_changed'>> {
        const insert = async () => {
          const [linked] = await run(
            withUsersLocked((locked) => [
              locked
                .insert(identities)
                .select(
                  sql`select ${randomUUID()}, ${userId}, ${issuer}, ${subject}, ${now()}
                    where exists (
                      select 1 from ${users}
                      where ${users.id} = ${userId} and ${users.passwordHash} = ${currentHash}
                    ) and not exists (
                      select 1 from ${identities} where ${identities.userId} = ${userId}
                    )`,
                )
                .returning({ id: identities.id }),
            ]),
          );
          if (linked.length > 0) return { ok: true as const };
          const [existing] = await run(
            db.select().from(identities).where(eq(identities.userId, userId)).limit(1),
          );
          const error = existing ? ('already_linked' as const) : ('password_changed' as const);
          return { ok: false as const, error };
        };
        return orFailure(insert(), identityTaken);
      },

      find(issuer: string, subject: string): Promise<Identity | undefined> {
        return findIdentity({ issuer, subject });
      },

      listForUser(userId: string): Promise<Identity[]> {
        return run(
          db
            .select()
            .from(identities)
            .where(eq(identities.userId, userId))
            .orderBy(asc(identities.createdAt), asc(identities.id)),
        );
      },

      async delete(id: string): Promise<void> {
        await run(db.delete(identities).where(eq(identities.id, id)));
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

      /** Moves the end of a session that stays signed in. Does nothing to any other, or once expired. */
      async extend(tokenHash: string, expiresAt: string): Promise<void> {
        await run(
          db
            .update(sessions)
            .set({ expiresAt })
            .where(
              and(
                eq(sessions.tokenHash, tokenHash),
                eq(sessions.staysSignedIn, true),
                gt(sessions.expiresAt, now()),
              ),
            ),
        );
      },

      async delete(tokenHash: string): Promise<void> {
        await run(db.delete(sessions).where(eq(sessions.tokenHash, tokenHash)));
      },

      /** Clears away sessions that `find` no longer returns. */
      async deleteExpired(): Promise<void> {
        await run(db.delete(sessions).where(lte(sessions.expiresAt, now())));
      },

      /** Ends all of a user's sessions, or all but the one they are using. */
      async deleteForUser(userId: string, exceptTokenHash?: string): Promise<void> {
        await run(
          db
            .delete(sessions)
            .where(
              and(
                eq(sessions.userId, userId),
                exceptTokenHash === undefined ? undefined : ne(sessions.tokenHash, exceptTokenHash),
              ),
            ),
        );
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
