import { z } from 'zod';

/** Counted in characters (Unicode code points), not in the units of `text.length`. */
export const passwordLimits = { min: 12, max: 128 } as const;

const lengthOf = (text: string) => Array.from(text).length;

/**
 * The rule in "Passwords" in `docs/spec/02-web-functional.md`, one requirement at a time. An app has
 * its own wording for each `id`. The messages here are for developers. `maxLength` is met by nearly
 * every password, so a form need only show it when it isn't.
 */
export const passwordRequirements = [
  {
    id: 'minLength',
    message: `At least ${String(passwordLimits.min)} characters`,
    isMet: (text: string) => lengthOf(text) >= passwordLimits.min,
  },
  {
    id: 'maxLength',
    message: `${String(passwordLimits.max)} characters or fewer`,
    isMet: (text: string) => lengthOf(text) <= passwordLimits.max,
  },
  {
    id: 'capitalLetter',
    message: 'A capital letter',
    isMet: (text: string) => /\p{Lu}/u.test(text),
  },
  { id: 'smallLetter', message: 'A small letter', isMet: (text: string) => /\p{Ll}/u.test(text) },
  { id: 'number', message: 'A number', isMet: (text: string) => /\p{N}/u.test(text) },
  {
    id: 'symbol',
    message: 'A symbol, such as ! or ?',
    // Anything else that can be typed, including a space. An accent stored as a character of its own
    // belongs to its letter, and control and invisible characters are nothing a person would count.
    isMet: (text: string) => /[^\p{L}\p{M}\p{N}\p{Cc}\p{Cf}\p{Cs}]/u.test(text),
  },
] as const;

export type PasswordRequirement = (typeof passwordRequirements)[number]['id'];

/** Which requirements a text meets, for a form to show while someone types. */
export function checkPassword(text: string): Record<PasswordRequirement, boolean> {
  return Object.fromEntries(
    passwordRequirements.map(({ id, isMet }) => [id, isMet(text)]),
  ) as Record<PasswordRequirement, boolean>;
}

/**
 * A password being set, anywhere. It is taken exactly as typed, so spaces at the ends stay. The error
 * has one issue for each requirement that isn't met.
 */
export const password = z
  .string()
  .superRefine((text, context) => {
    for (const { id, message, isMet } of passwordRequirements) {
      if (!isMet(text)) {
        context.addIssue({
          code: 'custom',
          message: `Needed: ${message}`,
          params: { requirement: id },
        });
      }
    }
  })
  .meta({
    format: 'password',
    minLength: passwordLimits.min,
    maxLength: passwordLimits.max,
    description: 'Needs a capital letter, a small letter, a number and a symbol.',
  });

/**
 * A password being checked, not set. It has no rule, so that one that breaks it is answered like any
 * other wrong password.
 */
export const existingPassword = z.string().meta({ format: 'password' });
