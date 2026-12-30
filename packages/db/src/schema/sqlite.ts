import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, unique, uniqueIndex } from 'drizzle-orm/sqlite-core';

// Keep in step with postgres.ts. compare.test.ts fails if they differ.

export const users = sqliteTable(
  'users',
  {
    id: text().primaryKey(),
    username: text().notNull(),
    email: text(),
    /** Empty for a user who only signs in through a provider. */
    passwordHash: text('password_hash'),
    role: text({ enum: ['admin', 'user'] }).notNull(),
    status: text({ enum: ['active', 'pending', 'disabled'] }).notNull(),
    /** Set with a temporary password. */
    mustChangePassword: integer('must_change_password', { mode: 'boolean' })
      .notNull()
      .default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('users_username_unique').on(sql`lower(${table.username})`),
    uniqueIndex('users_email_unique').on(sql`lower(${table.email})`),
  ],
);

/** A user's account at an OpenID Connect provider. */
export const identities = sqliteTable(
  'identities',
  {
    id: text().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    issuer: text().notNull(),
    subject: text().notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [unique('identities_issuer_subject_unique').on(table.issuer, table.subject)],
);

export const sessions = sqliteTable('sessions', {
  /** Not the token itself, so a copy of the database can't be used to sign in. */
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  createdAt: text('created_at').notNull(),
  expiresAt: text('expires_at').notNull(),
});

/** Settings for the whole app that an admin can change. */
export const settings = sqliteTable('settings', {
  key: text().primaryKey(),
  value: text().notNull(),
});
