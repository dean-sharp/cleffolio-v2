import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { hashPassword } from '../../apps/api/src/passwords.ts';
import { openDatabase, type Database, type NewUser } from '../../packages/db/src/index.ts';
import { builtAppData } from './built-app.ts';

/** The cookies of the admin that `setup.ts` creates in both apps. Most tests start with them. */
export const signedInState = path.join(import.meta.dirname, '../../test-results/signed-in.json');

export const newPassword = () => `${randomUUID()} Aa1`;

/** Uses the built app's database directly, for what no screen can do yet. */
export async function withDatabase<T>(use: (database: Database) => Promise<T>): Promise<T> {
  const database = await openDatabase({
    type: 'sqlite',
    file: path.join(builtAppData, 'db/cleffolio.sqlite'),
    backupFolder: path.join(builtAppData, 'backups'),
  });
  try {
    return await use(database);
  } finally {
    await database.close();
  }
}

/** Adds a user of their own for a test, so that tests can run at the same time. */
export async function addPerson(values: Partial<NewUser> = {}) {
  const password = newPassword();
  const passwordHash = await hashPassword(password);
  const username = `person-${randomUUID().slice(0, 8)}`;
  const added = await withDatabase((database) =>
    database.users.create({ username, role: 'user', status: 'active', passwordHash, ...values }),
  );
  if (!added.ok) throw new Error(added.error);
  return { id: added.user.id, username, password };
}

export const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

export async function signIn(page: Page, username: string, password: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Username' }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
