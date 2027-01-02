import { is, SQL, type Column } from 'drizzle-orm';
import { getTableConfig as getPostgresTable, PgDialect, PgTable } from 'drizzle-orm/pg-core';
import {
  getTableConfig as getSqliteTable,
  SQLiteSyncDialect,
  SQLiteTable,
} from 'drizzle-orm/sqlite-core';

/**
 * Column types that hold the same values in both databases. Before adding one, check its range. A
 * PostgreSQL `integer` is smaller than SQLite's, so use `bigint` there for every whole number.
 */
const sameType: Record<string, string> = {
  PgText: 'text',
  SQLiteText: 'text',
  PgBoolean: 'boolean',
  SQLiteBoolean: 'boolean',
  PgBigInt53: 'whole number',
  SQLiteInteger: 'whole number',
  // Sorted by character code, as SQLite sorts all text.
  'text COLLATE "C"': 'text',
};

type TableConfig = ReturnType<typeof getPostgresTable> | ReturnType<typeof getSqliteTable>;
type ToText = (sql: SQL) => string;

const columnNames = (columns: readonly unknown[], toText: ToText) =>
  columns.map((column) => (is(column, SQL) ? toText(column) : (column as Column).name));

function describeColumn(column: Column, toText: ToText) {
  // Every type made with `customType` has the same name here, so go by its SQL.
  const ownType = column.columnType === 'PgCustomColumn' ? column.getSQLType() : column.columnType;
  const type = sameType[ownType];
  if (!type) throw new Error(`Add ${ownType} to sameType in compare.ts`);
  const value: unknown = column.default;
  return {
    type,
    values: column.enumValues,
    notNull: column.notNull,
    primaryKey: column.primary,
    unique: column.isUnique && column.uniqueName,
    default: is(value, SQL) ? toText(value) : value,
  };
}

function describeTable(table: TableConfig, toText: ToText) {
  return {
    columns: Object.fromEntries<unknown>(
      table.columns.map((column) => [column.name, describeColumn(column, toText)]),
    ),
    primaryKeys: table.primaryKeys.map((key) => columnNames(key.columns, toText)),
    uniques: Object.fromEntries<unknown>(
      table.uniqueConstraints.map((unique) => [
        String(unique.name),
        columnNames(unique.columns, toText),
      ]),
    ),
    indexes: Object.fromEntries<unknown>(
      table.indexes.map(({ config }) => [
        String(config.name),
        {
          columns: columnNames(config.columns, toText),
          unique: config.unique,
          where: config.where && toText(config.where),
        },
      ]),
    ),
    foreignKeys: table.foreignKeys.map((key) => {
      const { columns, foreignColumns, foreignTable } = key.reference();
      return {
        columns: columnNames(columns, toText),
        to: is(foreignTable, PgTable)
          ? getPostgresTable(foreignTable).name
          : getSqliteTable(foreignTable).name,
        foreignColumns: columnNames(foreignColumns, toText),
        // Drizzle only fills in the default for PostgreSQL.
        onDelete: key.onDelete ?? 'no action',
        onUpdate: key.onUpdate ?? 'no action',
      };
    }),
    checks: Object.fromEntries(table.checks.map((check) => [check.name, toText(check.value)])),
  };
}

/** Everything about a schema that has to be the same in both databases, in a form to compare. */
export function describeSchema(schema: Record<string, unknown>) {
  const postgres = new PgDialect();
  const sqlite = new SQLiteSyncDialect();
  return Object.fromEntries(
    Object.entries(schema).map(([exportName, table]) => {
      if (is(table, PgTable)) {
        const config = getPostgresTable(table);
        const toText = (sql: SQL) => postgres.sqlToQuery(sql).sql;
        return [exportName, { name: config.name, ...describeTable(config, toText) }];
      }
      if (is(table, SQLiteTable)) {
        const config = getSqliteTable(table);
        const toText = (sql: SQL) => sqlite.sqlToQuery(sql).sql;
        return [exportName, { name: config.name, ...describeTable(config, toText) }];
      }
      throw new Error(`${exportName} isn't a table, so it can't be compared`);
    }),
  );
}
