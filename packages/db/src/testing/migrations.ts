import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { onTestFinished } from 'vitest';

export type Dialect = 'sqlite' | 'postgres';

export const migrationsFolder = (dialect: Dialect) =>
  path.join(import.meta.dirname, '../../migrations', dialect);

export interface Journal {
  entries: { idx: number; when: number; tag: string; version: string; breakpoints: boolean }[];
}

export const readJournal = (folder: string) =>
  JSON.parse(readFileSync(path.join(folder, 'meta/_journal.json'), 'utf8')) as Journal;

function copyMigrations(dialect: Dialect): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'cleffolio-migrations-'));
  onTestFinished(() => {
    rmSync(folder, { recursive: true });
  });
  cpSync(migrationsFolder(dialect), folder, { recursive: true });
  return folder;
}

function writeJournal(folder: string, journal: Journal): void {
  writeFileSync(path.join(folder, 'meta/_journal.json'), JSON.stringify(journal));
}

/** A copy of only the app's first migrations, as in an earlier release. */
export function withFirstMigrations(dialect: Dialect, count: number): string {
  const folder = copyMigrations(dialect);
  const journal = readJournal(folder);
  writeJournal(folder, { ...journal, entries: journal.entries.slice(0, count) });
  return folder;
}

/** A copy of the app's migrations with one more at the end, as in the next release. */
export function withNextMigration(dialect: Dialect, sql: string): string {
  const folder = copyMigrations(dialect);
  const journal = readJournal(folder);
  const last = journal.entries.at(-1);
  if (!last) throw new Error('There are no migrations');
  journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1, tag: 'next' });
  writeJournal(folder, journal);
  writeFileSync(path.join(folder, 'next.sql'), sql);
  return folder;
}
