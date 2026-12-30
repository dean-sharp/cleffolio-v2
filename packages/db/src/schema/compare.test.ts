import { sql } from 'drizzle-orm';
import { index, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import * as sqliteCore from 'drizzle-orm/sqlite-core';
import { expect, test } from 'vitest';
import { describeSchema } from './compare.ts';
import * as postgres from './postgres.ts';
import * as sqlite from './sqlite.ts';

test('the two schemas are the same', () => {
  expect(Object.keys(postgres).sort()).toEqual(['identities', 'sessions', 'settings', 'users']);
  expect(describeSchema(sqlite)).toEqual(describeSchema(postgres));
});

const parent = pgTable('parent', { id: text().primaryKey() });
const example = pgTable('example', { a: text() });

test.each([
  ['a column', pgTable('example', { a: text(), b: text() })],
  ['a column name', pgTable('example', { a: text('b') })],
  ['the table name', pgTable('other', { a: text() })],
  ['not null', pgTable('example', { a: text().notNull() })],
  ['a default', pgTable('example', { a: text().default('x') })],
  ['allowed values', pgTable('example', { a: text({ enum: ['x'] }) })],
  ['the primary key', pgTable('example', { a: text().primaryKey() })],
  ['a unique column', pgTable('example', { a: text().unique() })],
  ['a foreign key', pgTable('example', { a: text().references(() => parent.id) })],
  ['an index', pgTable('example', { a: text() }, (table) => [index('i').on(table.a)])],
])('a difference in %s is noticed', (_, changed) => {
  expect(describeSchema({ example: changed })).not.toEqual(describeSchema({ example }));
});

test('a difference in an index expression is noticed', () => {
  const one = pgTable('t', { a: text() }, (table) => [uniqueIndex('i').on(sql`lower(${table.a})`)]);
  const other = sqliteCore.sqliteTable('t', { a: sqliteCore.text() }, (table) => [
    sqliteCore.uniqueIndex('i').on(sql`upper(${table.a})`),
  ]);
  expect(describeSchema({ t: other })).not.toEqual(describeSchema({ t: one }));
});

test('a column type nobody has compared is refused', () => {
  const table = sqliteCore.sqliteTable('t', { a: sqliteCore.integer() });
  expect(() => describeSchema({ table })).toThrow('Add SQLiteInteger to sameType');
});
