import type { Database, NewUser } from './repositories.ts';

/** `example.com` is reserved for examples, so no real person has these addresses. */
export const sampleUsers = [
  { username: 'sample-admin', email: 'sample-admin@example.com', role: 'admin', status: 'active' },
  { username: 'sample-anna', email: 'sample-anna@example.com', role: 'user', status: 'active' },
  { username: 'sample-ben', email: 'sample-ben@example.com', role: 'user', status: 'active' },
] as const satisfies NewUser[];

/**
 * Adds the sample users that aren't there yet, and returns their usernames. If the database has any
 * other user, it may be one that people use, so nothing is added.
 */
export async function seedUsers({
  users,
}: Pick<Database, 'users'>): Promise<
  { ok: true; added: string[] } | { ok: false; error: 'has_real_users' }
> {
  const existing = await users.list();
  const isSample = ({ username, email }: { username: string; email: string | null }) =>
    sampleUsers.some((sample) => sample.username === username && sample.email === email);
  if (!existing.every(isSample)) return { ok: false, error: 'has_real_users' };

  const added: string[] = [];
  for (const sample of sampleUsers) {
    if (existing.some(({ username }) => username === sample.username)) continue;
    const result = await users.create(sample);
    if (!result.ok) throw new Error(`Can't add ${sample.username}: ${result.error}`);
    added.push(sample.username);
  }
  return { ok: true, added };
}
