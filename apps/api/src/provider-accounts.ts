import { field, fieldLimits } from '@cleffolio/contracts';
import type { Database, User } from '@cleffolio/db';
import type { ProviderConfig } from './config.ts';
import type { ProviderPerson } from './provider.ts';

/** A name that fits the username rule, from the first of the provider's details that gives one. */
function usernameFrom({ username, verifiedEmail, name }: ProviderPerson): string {
  for (const text of [username, verifiedEmail, name]) {
    const candidate = (text?.split('@')[0] ?? '')
      .normalize('NFKD')
      // The accents, which that took off their letters.
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .slice(0, fieldLimits.username.max)
      .replace(/^[._-]+|[._-]+$/g, '');
    if (field.username.safeParse(candidate).success) return candidate;
  }
  return 'user';
}

function withNumber(username: string, number: number): string {
  const suffix = String(number);
  return `${username.slice(0, fieldLimits.username.max - suffix.length)}${suffix}`;
}

function isAllowed(email: string, { emails, domains }: ProviderConfig['allowlist']): boolean {
  const address = email.toLowerCase();
  return emails.includes(address) || domains.includes(address.slice(address.indexOf('@') + 1));
}

/**
 * Creates the account of someone who signed in through the provider for the first time. The very first
 * user becomes the admin.
 */
export async function createProviderUser(
  database: Database,
  person: ProviderPerson,
  allowlist: ProviderConfig['allowlist'],
): Promise<{ ok: true; user: User } | { ok: false; error: 'email_in_use' }> {
  const identity = { issuer: person.issuer, subject: person.subject };
  const email = field.email.safeParse(person.verifiedEmail).data ?? null;
  const displayName = field.displayName.safeParse(person.name).data;
  const username = usernameFrom(person);
  const details = { email, ...(displayName !== undefined && { displayName }) };

  const first = await database.users.createFirst({ ...details, username }, identity);
  if (first.ok) return first;

  const status = email !== null && isAllowed(email, allowlist) ? 'active' : 'pending';
  for (let number = 1; ; number += 1) {
    const created = await database.users.create(
      {
        ...details,
        username: number === 1 ? username : withNumber(username, number),
        role: 'user',
        status,
      },
      identity,
    );
    if (created.ok) return created;
    switch (created.error) {
      case 'username_taken':
        continue;
      case 'email_taken':
        return { ok: false, error: 'email_in_use' };
      case 'identity_taken': {
        // Another request of the same person was faster.
        const user = await findProviderUser(database, identity);
        if (!user) throw new Error('The identity has no user');
        return { ok: true, user };
      }
    }
  }
}

export async function findProviderUser(
  database: Database,
  { issuer, subject }: Pick<ProviderPerson, 'issuer' | 'subject'>,
): Promise<User | undefined> {
  const identity = await database.identities.find(issuer, subject);
  return identity && database.users.find(identity.userId);
}
