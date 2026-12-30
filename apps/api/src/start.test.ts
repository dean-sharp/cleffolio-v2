import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openDatabase, type Database } from '@cleffolio/db';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { databaseConfig, runApp, startApp } from './start.ts';

// The real one, but recorded, so that a test can reach the database the app opened.
vi.mock(import('@cleffolio/db'), async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, openDatabase: vi.fn(original.openDatabase) };
});

let dataFolder: string;
beforeEach(() => {
  dataFolder = mkdtempSync(path.join(tmpdir(), 'cleffolio-api-'));
});
afterEach(() => {
  rmSync(dataFolder, { recursive: true });
});

test('the database is ready once the app has started', async () => {
  const server = await startApp({ DATA_DIR: dataFolder }, '127.0.0.1', 0);
  try {
    expect(existsSync(path.join(dataFolder, 'db/cleffolio.sqlite'))).toBe(true);
    const { port } = server.server.address() as AddressInfo;
    expect((await fetch(`http://127.0.0.1:${String(port)}/api/unknown`)).status).toBe(404);
  } finally {
    await server.close();
  }
});

test('closing the server closes the database', async () => {
  const server = await startApp({ DATA_DIR: dataFolder }, '127.0.0.1', 0);
  const opened: unknown = await vi.mocked(openDatabase).mock.results.at(-1)?.value;
  const database = opened as Database;
  expect(await database.settings.get('a')).toBeUndefined();

  await server.close();
  await expect(database.settings.get('a')).rejects.toThrow('not open');
});

test('a port that is in use stops the app', async () => {
  const server = await startApp({ DATA_DIR: dataFolder }, '127.0.0.1', 0);
  try {
    const { port } = server.server.address() as AddressInfo;
    await expect(startApp({ DATA_DIR: dataFolder }, '127.0.0.1', port)).rejects.toThrow(
      'EADDRINUSE',
    );
  } finally {
    await server.close();
  }
});

function breakDatabase(): void {
  mkdirSync(path.join(dataFolder, 'db'));
  writeFileSync(path.join(dataFolder, 'db/cleffolio.sqlite'), 'not a database '.repeat(50));
}

test('a database that cannot be updated is explained, and gives a failing exit code', async () => {
  breakDatabase();
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    expect(await runApp({ DATA_DIR: dataFolder }, '127.0.0.1', 0)).toBe(1);
    expect(log.mock.calls).toEqual([[expect.stringContaining('file is not a database')]]);
  } finally {
    log.mockRestore();
  }
});

test('a database that cannot be updated stops the process with one clear line', () => {
  breakDatabase();

  const result = spawnSync(process.execPath, [path.join(import.meta.dirname, 'main.ts')], {
    env: { ...process.env, DATABASE_URL: '', DATA_DIR: dataFolder },
    encoding: 'utf8',
    timeout: 20_000,
  });

  expect(result.status).toBe(1);
  expect(result.stderr.trim()).toMatch(/^Can't update the database .*file is not a database.*$/);
  expect(result.stdout).not.toContain('listening');
});

test('an empty DATA_DIR is the same as none', () => {
  expect(databaseConfig({ DATA_DIR: '' })).toEqual(databaseConfig({}));
});

test('DATABASE_URL selects PostgreSQL', () => {
  const connectionString = 'postgres://localhost/cleffolio';
  expect(databaseConfig({ DATABASE_URL: connectionString, DATA_DIR: dataFolder })).toEqual({
    type: 'postgres',
    connectionString,
  });
});
