import { hashPassword } from './passwords.ts';

const lifetime = 7 * 24 * 60 * 60_000;

/** The changes to a user that give them a password they have to replace. */
export const temporaryPassword = async (password: string) => ({
  passwordHash: await hashPassword(password),
  mustChangePassword: true,
  temporaryPasswordExpiresAt: new Date(Date.now() + lifetime).toISOString(),
});
