import { sql } from 'drizzle-orm';
import {
  type AnySQLiteColumn,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

// Keep in step with postgres.ts. compare.test.ts fails if they differ.

export const users = sqliteTable(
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
    mustChangePassword: integer('must_change_password', { mode: 'boolean' })
      .notNull()
      .default(false),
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
  /** Whether using the session makes it last longer. If not, it ends when it was first going to. */
  staysSignedIn: integer('stays_signed_in', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
  expiresAt: text('expires_at').notNull(),
});

/** Settings for the whole app that an admin can change. */
export const settings = sqliteTable('settings', {
  key: text().primaryKey(),
  value: text().notNull(),
});

/** The instruments that people choose from. The migration that made the table filled it. */
export const instruments = sqliteTable('instruments', {
  id: text().primaryKey(),
  name: text().notNull(),
  /** The name as `nameKey` in text.ts makes it, so that no two differ only in case. */
  nameKey: text('name_key').notNull().unique('instruments_name_key_unique'),
  /** Empty while it can be chosen for new music. */
  retiredAt: text('retired_at'),
});

/** Filled by the migration that made the table, like `instruments`. */
export const difficultyLevels = sqliteTable('difficulty_levels', {
  id: text().primaryKey(),
  name: text().notNull(),
  /** As for an instrument. */
  nameKey: text('name_key').notNull().unique('difficulty_levels_name_key_unique'),
  /** Easiest first. */
  sortOrder: integer('sort_order').notNull(),
  /** Empty while it can be chosen for new music. A retired level keeps its place in the order. */
  retiredAt: text('retired_at'),
});

/** The `folded` columns are for searching and sorting, and are made by `foldText` in text.ts. */
export const pieces = sqliteTable(
  'pieces',
  {
    id: text().primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    titleFolded: text('title_folded').notNull(),
    description: text(),
    descriptionFolded: text('description_folded'),
    composer: text(),
    composerFolded: text('composer_folded'),
    /** Starts with the surname. Empty if there is no composer. */
    composerSort: text('composer_sort'),
    style: text(),
    styleFolded: text('style_folded'),
    source: text(),
    sourceFolded: text('source_folded'),
    /** Empty if the piece has no editions. */
    primaryEditionId: text('primary_edition_id').references((): AnySQLiteColumn => editions.id, {
      onDelete: 'set null',
    }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('pieces_owner_id_index').on(table.ownerId),
    // Deleting an edition looks for the pieces that refer to it.
    index('pieces_primary_edition_id_index').on(table.primaryEditionId),
  ],
);

/** A version of a piece in one format. */
export const editions = sqliteTable(
  'editions',
  {
    id: text().primaryKey(),
    pieceId: text('piece_id')
      .notNull()
      .references(() => pieces.id, { onDelete: 'cascade' }),
    /** Its place among the piece's editions, from 1. */
    position: integer().notNull(),
    name: text().notNull(),
    format: text({ enum: ['pdf', 'images', 'musicxml', 'guitarpro'] }).notNull(),
    kind: text({ enum: ['score', 'part', 'tab', 'lead-sheet'] }).notNull(),
    arranger: text(),
    arrangerFolded: text('arranger_folded'),
    /** The contracts will have the list of keys. */
    key: text(),
    /** The top and bottom of the time signature. */
    timeTop: integer('time_top'),
    timeBottom: integer('time_bottom'),
    difficultyLevelId: text('difficulty_level_id').references(() => difficultyLevels.id),
  },
  (table) => [index('editions_piece_id_index').on(table.pieceId)],
);

/** An instrument or level that is in use can't be deleted, only retired. */
export const editionInstruments = sqliteTable(
  'edition_instruments',
  {
    editionId: text('edition_id')
      .notNull()
      .references(() => editions.id, { onDelete: 'cascade' }),
    instrumentId: text('instrument_id')
      .notNull()
      .references(() => instruments.id),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.instrumentId] })],
);

/** A saved file. Deleting the row leaves the file itself on the disk. */
export const files = sqliteTable(
  'files',
  {
    /** The ID it had as an upload. */
    id: text().primaryKey(),
    editionId: text('edition_id')
      .notNull()
      .references(() => editions.id, { onDelete: 'cascade' }),
    /** Its place among the edition's files, from 1. */
    pageNumber: integer('page_number').notNull(),
    /** Where it is in the data folder. Never made from anything the user sent. */
    path: text().notNull(),
    /** Found by checking the content. */
    mimeType: text('mime_type').notNull(),
    /** In bytes. */
    size: integer().notNull(),
    hash: text().notNull(),
  },
  (table) => [index('files_edition_id_index').on(table.editionId)],
);

/** A file that has been uploaded and checked, and is waiting to be saved as part of a piece. */
export const uploads = sqliteTable(
  'uploads',
  {
    id: text().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** What the user called it. Only for suggesting names: never use it in a path. */
    fileName: text('file_name').notNull(),
    path: text().notNull(),
    mimeType: text('mime_type').notNull(),
    size: integer().notNull(),
    hash: text().notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('uploads_user_id_index').on(table.userId)],
);
