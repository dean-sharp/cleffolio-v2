import { argon2, randomBytes, timingSafeEqual, type Argon2Parameters } from 'node:crypto';
import { promisify } from 'node:util';
import type { User } from '@cleffolio/db';

const deriveKey = promisify(argon2);

/**
 * What OWASP recommends for Argon2id, with the memory in KiB. Each hash names the cost it was made
 * with, so raising these doesn't break the ones already stored.
 */
const cost = { memory: 19_456, passes: 2, parallelism: 1 };
const saltLength = 16;
const keyLength = 32;

type Cost = Pick<Argon2Parameters, 'memory' | 'passes' | 'parallelism'>;

const derive = (password: string, salt: Buffer, tagLength: number, parameters: Cost) =>
  deriveKey('argon2id', { message: password, nonce: salt, tagLength, ...parameters });

const encode = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

/** Gives the usual text form: `$argon2id$v=19$m=…,t=…,p=…$salt$hash`. The salt is new every time. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(saltLength);
  const key = await derive(password, salt, keyLength, cost);
  const { memory, passes, parallelism } = cost;
  return `$argon2id$v=19$m=${String(memory)},t=${String(passes)},p=${String(parallelism)}$${encode(salt)}$${encode(key)}`;
}

/** What to tell someone whose temporary password was right, but too old. */
export const temporaryPasswordExpiredBody = {
  code: 'temporary_password_expired',
  message: 'This temporary password has expired. Ask an admin for a new one',
} as const;

export function hasExpiredPassword({ temporaryPasswordExpiresAt }: User): boolean {
  return (
    temporaryPasswordExpiresAt !== null && Date.parse(temporaryPasswordExpiresAt) <= Date.now()
  );
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const [, memory, passes, parallelism, salt, key] =
    /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([\w+/]+)\$([\w+/]+)$/.exec(hash) ?? [];
  if (!salt || !key) throw new Error('A stored password hash is not in the expected format');
  const expected = Buffer.from(key, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'), expected.length, {
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
  });
  return timingSafeEqual(actual, expected);
}
