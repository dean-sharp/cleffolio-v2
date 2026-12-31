import { expect, test } from 'vitest';
import { hashPassword, verifyPassword } from './passwords.ts';

test('a hash is Argon2id, and only the same text matches it', async () => {
  const hash = await hashPassword(' Pässword 1! ');

  expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[\w+/]{22}\$[\w+/]{43}$/);
  expect(await verifyPassword(' Pässword 1! ', hash)).toBe(true);
  expect(await verifyPassword('Pässword 1!', hash)).toBe(false);
  expect(await verifyPassword('', hash)).toBe(false);
});

test('the same password hashes differently each time, because of its salt', async () => {
  const [first, second] = await Promise.all([hashPassword('same'), hashPassword('same')]);
  const saltOf = (hash: string) => hash.split('$')[4];

  expect(first).not.toBe(second);
  expect(saltOf(first)).not.toBe(saltOf(second));
});

test('a hash from another program, with another cost, is understood', async () => {
  // From the tests of the reference implementation, for "password" and the salt "somesalt".
  const hash =
    '$argon2id$v=19$m=256,t=2,p=1$c29tZXNhbHQ$nf65EOgLrQMR/uIPnA4rEsF5h7TKyQwu9U1bMCHGi/4';
  expect(await verifyPassword('password', hash)).toBe(true);
  expect(await verifyPassword('Password', hash)).toBe(false);
});

test('a hash that can’t be read is an error, not a wrong password', async () => {
  await expect(verifyPassword('password', 'nonsense')).rejects.toThrow('expected format');
});
