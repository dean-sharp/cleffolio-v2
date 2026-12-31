import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import { openDatabase } from '../../packages/db/src/index.ts';
import { readConfig } from '../../apps/api/src/config.ts';
import { verifyPassword } from '../../apps/api/src/passwords.ts';
import { password } from '../../packages/contracts/src/index.ts';
import { seed } from './seed.ts';

function createEnv(): { DATA_DIR: string } {
  const folder = mkdtempSync(path.join(tmpdir(), 'cleffolio-seed-'));
  onTestFinished(() => {
    rmSync(folder, { recursive: true });
  });
  return { DATA_DIR: folder };
}

async function canSignIn(env: NodeJS.ProcessEnv, text: string): Promise<boolean> {
  const database = await openDatabase(readConfig(env).database);
  const user = await database.users.findByUsername('sample-ben');
  await database.close();
  return verifyPassword(text, user?.passwordHash ?? '');
}

test('the password comes from SEED_PASSWORD, and isn’t repeated', async () => {
  const env = { ...createEnv(), SEED_PASSWORD: ['Chosen', 'for', 'test', '1'].join(' ') };
  const { ok, message } = await seed(env);

  expect(ok).toBe(true);
  expect(message).not.toContain(env.SEED_PASSWORD);
  expect(await canSignIn(env, env.SEED_PASSWORD)).toBe(true);
});

test('without SEED_PASSWORD, a new password is made and printed each time', async () => {
  const env = createEnv();
  const printed = async () => (await seed(env)).message.split(' ').at(-1) ?? '';
  const first = await printed();
  const second = await printed();

  expect(password.safeParse(second).error).toBeUndefined();
  expect(second).not.toBe(first);
  expect(await canSignIn(env, second)).toBe(true);
});

test('a SEED_PASSWORD that breaks the rule is explained, and changes nothing', async () => {
  const env = createEnv();
  expect(await seed({ ...env, SEED_PASSWORD: 'short' })).toEqual({
    ok: false,
    message: expect.stringMatching(/^SEED_PASSWORD must .*At least 12 characters/) as string,
  });
  expect(readdirSync(env.DATA_DIR)).toEqual([]);
});

test('it uses the API’s database, and refuses once that has a real user', async () => {
  const env = createEnv();

  expect(await seed(env)).toMatchObject({
    ok: true,
    message: expect.stringContaining('Added') as string,
  });
  expect(await seed(env)).toMatchObject({ ok: true });

  const database = await openDatabase(readConfig(env).database);
  expect(await database.users.findByUsername('sample-admin')).toBeDefined();
  await database.users.create({ username: 'zoe', role: 'user', status: 'active' });
  await database.close();
  expect(await seed(env)).toMatchObject({ ok: false });
});

test('a wrong setting is explained', async () => {
  expect(await seed({ DATABASE_URL: 'nonsense' })).toMatchObject({
    ok: false,
    message: expect.stringContaining('DATABASE_URL') as string,
  });
});
