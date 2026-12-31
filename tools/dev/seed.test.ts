import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import { openDatabase } from '../../packages/db/src/index.ts';
import { readConfig } from '../../apps/api/src/config.ts';
import { seed } from './seed.ts';

test('it uses the API’s database, and refuses once that has a real user', async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'cleffolio-seed-'));
  onTestFinished(() => {
    rmSync(folder, { recursive: true });
  });
  const env = { DATA_DIR: folder };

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
