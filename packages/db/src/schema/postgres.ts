import { sql } from 'drizzle-orm';
import { boolean, pgTable, text, unique, uniqueIndex } from 'drizzle-orm/pg-core';

// Keep in step with sqlite.ts. compare.test.ts fails if they differ.

export const users = pgTable(
  'users',
  {
    id: text().primaryKey(),
    username: text().notNull(),
    /** The name other people see. Not unique. */
    displayName: text('display_name').notNull(),
    email: text(),
    /** Empty for a user who only signs in through a provider. */
    passwordHash: text('password_hash'),
    /** Empty if there is no password, or if it was set before this was recorded. */
    passwordChangedAt: text('password_changed_at'),
    role: text({ enum: ['admin', 'user'] }).notNull(),
    status: text({ enum: ['active', 'pending', 'disabled'] }).notNull(),
    /** Set with a temporary password. */
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    /** Set with a temporary password, and empty for any other. */
    temporaryPasswordExpiresAt: text('temporary_password_expires_at'),
    /** `device` matches the device's own setting. */
    theme: text({ enum: ['device', 'light', 'dark'] })
      .notNull()
      .default('device'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('users_username_unique').on(sql`lower(${table.username})`),
    uniqueIndex('users_email_unique').on(sql`lower(${table.email})`),
  ],
);

/** A user's account at an OpenID Connect provider. */
export const identities = pgTable(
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

export const sessions = pgTable('sessions', {
  /** Not the token itself, so a copy of the database can't be used to sign in. */
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Whether using the session makes it last longer. If not, it ends when it was first going to. */
  staysSignedIn: boolean('stays_signed_in').notNull().default(false),
  createdAt: text('created_at').notNull(),
  expiresAt: text('expires_at').notNull(),
});

/** Settings for the whole app that an admin can change. */
export const settings = pgTable('settings', {
  key: text().primaryKey(),
  value: text().notNull(),
});
