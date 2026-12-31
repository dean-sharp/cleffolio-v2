import { z } from 'zod';
import { field } from './fields.ts';
import { id, timestamp } from './values.ts';

export const userRole = z.enum(['admin', 'user']);
export const userStatus = z.enum(['active', 'pending', 'disabled']);
export const signInMethod = z.enum(['password', 'provider']);

/** What a user sees about themselves and an admin sees about them. */
export const account = z.object({
  id,
  username: field.username,
  displayName: field.displayName,
  email: field.email.nullable(),
  role: userRole,
  status: userStatus,
  signInMethods: z.array(signInMethod).describe('The ways this user can sign in.'),
});
export type Account = z.infer<typeof account>;

/** `device` matches the device's own setting. */
export const theme = z.enum(['device', 'light', 'dark']);

/** The person who is signed in. */
export const currentUser = account.extend({
  theme,
  mustChangePassword: z
    .boolean()
    .describe(
      'They signed in with a temporary password. Until they replace it, they can only do that, get this, and sign out.',
    ),
  passwordChangedAt: timestamp
    .nullable()
    .describe('Null if they have no password, or if it was set before this was recorded.'),
});
export type CurrentUser = z.infer<typeof currentUser>;
