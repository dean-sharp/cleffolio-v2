import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { DatabaseError, openDatabase, type Database, type UserChanges } from '@cleffolio/db';
import { afterEach, expect, test, vi } from 'vitest';
import { recoverAdmin } from './admin-recovery.ts';
import { addProviderUser, addUser, createClient, password, start } from './testing/client.ts';
import { createFolder } from './testing/server.ts';

// The real one, unless a test makes it fail.
vi.mock('@cleffolio/db', { spy: true });

const newPassword = `${password} new`;
const day = 24 * 60 * 60_000;
const ctrlC = '\u0003';
const ctrlZ = '\u001a';

afterEach(() => {
  vi.useRealTimers();
});

/** Runs it at a terminal where someone gives each answer once they are asked for it. */
async function run(args: string[], dataFolder: string, answers: string[] = []) {
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode: vi.fn() });
  const output = new PassThrough();
  let shown = '';
  const left = [...answers];
  output.on('data', (chunk: Buffer) => {
    const text = chunk.toString();
    shown += text;
    if (!text.endsWith(': ')) return;
    // Nothing typed before this would be hidden.
    expect(input.setRawMode).toHaveBeenLastCalledWith(true);
    const answer = left.shift() ?? ctrlC;
    setImmediate(() => input.write(answer === ctrlC ? answer : `${answer}\r`));
  });
  const outcome = await recoverAdmin(args, { DATA_DIR: dataFolder }, { input, output });
  expect(left).toEqual([]);
  return { ...outcome, shown, hidden: input.setRawMode.mock.calls.flat() as boolean[] };
}

/** The app, running, with an admin who is signed in. */
async function startWithAdmin(values?: UserChanges) {
  const started = await start();
  const { id } = await addUser(started.database, { role: 'admin' });
  await started.client.signIn('anna');
  if (values) await started.database.users.update(id, values);
  return { ...started, id };
}

const signInWith = async (client: ReturnType<typeof createClient>, text: string) => {
  const response = await client.signIn('anna', true, text);
  return [response.statusCode, response.json<unknown>()];
};

test('an admin gets a temporary password while the app runs, and it is never shown', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const { server, client, database, dataFolder, log, id } = await startWithAdmin();
  await addUser(database, { username: 'ben' });
  const ben = createClient(server);
  await ben.signIn('ben');

  const args = ['reset-password', 'Anna'];
  const { ok, message, shown } = await run(args, dataFolder, [newPassword, newPassword]);
  expect(ok).toBe(true);
  expect(message).toContain('anna has a new password');
  for (const text of [message, shown, log.join('')]) {
    expect(text).not.toContain(newPassword);
    expect(text).not.toContain('argon2');
  }

  expect((await client.getMe()).statusCode).toBe(401);
  expect((await ben.getMe()).statusCode).toBe(200);
  expect(await signInWith(client, password)).toMatchObject([401, { code: 'wrong_credentials' }]);
  expect(await signInWith(client, newPassword)).toMatchObject([200, { mustChangePassword: true }]);
  expect((await client.get('/api/v1/admin/users')).json()).toMatchObject({
    code: 'password_change_required',
  });

  vi.setSystemTime(Date.now() + 7 * day - 1000);
  expect(await signInWith(client, newPassword)).toMatchObject([200, { id }]);
  vi.setSystemTime(Date.now() + 1000);
  expect(await signInWith(client, newPassword)).toMatchObject([
    401,
    { code: 'temporary_password_expired' },
  ]);
});

test.each(['disabled', 'pending'] as const)('an admin who is %s is made active', async (status) => {
  const { client, database, dataFolder, id } = await startWithAdmin();
  // Otherwise the last active admin can't lose their access.
  await addUser(database, { username: 'ben', role: 'admin' });
  expect(await database.users.update(id, { status })).toMatchObject({ ok: true });

  const args = ['reset-password', 'anna'];
  expect(await run(args, dataFolder, [newPassword, newPassword])).toMatchObject({ ok: true });
  expect((await client.getMe()).statusCode).toBe(401);
  expect(await signInWith(client, newPassword)).toMatchObject([200, { status: 'active' }]);
});

test.each(['active', 'disabled'] as const)(
  'an admin with a provider account that is %s is switched to a password, and told so',
  async (status) => {
    const { client, database, dataFolder } = await startWithAdmin();
    const { id, token } = await addProviderUser(database, {
      username: 'ben',
      role: 'admin',
      status,
    });
    const args = ['reset-password', 'ben'];

    const stopped = await run(args, dataFolder, [ctrlC]);
    expect(stopped).toMatchObject({ ok: false, message: 'Stopped. Nothing has been changed.' });
    // Before it asks, so that they can still stop.
    expect(stopped.shown).toMatch(/A password replaces that for good.*New temporary password/s);
    expect(await database.identities.listForUser(id)).toHaveLength(1);

    const { ok, message } = await run(args, dataFolder, [newPassword, newPassword]);
    expect([ok, message]).toEqual([true, expect.stringContaining('It replaces the provider')]);
    expect(await database.identities.listForUser(id)).toEqual([]);
    client.useToken(token);
    expect((await client.getMe()).statusCode).toBe(401);
    const signedIn = await client.signIn('ben', true, newPassword);
    expect(signedIn.json()).toMatchObject({ status: 'active', signInMethods: ['password'] });
  },
);

test('an admin who has a password hears nothing about a provider', async () => {
  const { dataFolder } = await startWithAdmin();
  const { message, shown } = await run(['reset-password', 'anna'], dataFolder, [
    newPassword,
    newPassword,
  ]);
  expect(message + shown).not.toContain('provider');
});

test('a provider account that is waiting is not switched until it is promoted', async () => {
  const { database, dataFolder } = await startWithAdmin();
  const { id } = await addProviderUser(database, {
    username: 'ben',
    role: 'admin',
    status: 'pending',
  });
  const before = await database.users.find(id);
  const args = ['reset-password', 'ben'];
  expect(await run(args, dataFolder)).toMatchObject({
    ok: false,
    message: expect.stringContaining('Use promote first') as string,
    shown: '',
  });
  expect(await database.users.find(id)).toEqual(before);
  expect(await database.identities.listForUser(id)).toHaveLength(1);

  expect(await run(['promote', 'ben'], dataFolder)).toMatchObject({ ok: true });
  expect(await run(args, dataFolder, [newPassword, newPassword])).toMatchObject({ ok: true });
});

test('it asks again until the password follows the rule and is repeated', async () => {
  const { client, dataFolder } = await startWithAdmin();
  const answers = ['short', newPassword, `${newPassword}x`, newPassword, newPassword];
  const { ok, shown } = await run(['reset-password', 'anna'], dataFolder, answers);

  expect(ok).toBe(true);
  expect(shown).toContain('At least 12 characters');
  expect(shown).toContain('The two were different');
  expect(shown).not.toContain('short');
  expect(shown).not.toContain(newPassword);
  expect(await signInWith(client, newPassword)).toMatchObject([200, {}]);
});

test('Ctrl+Z doesn’t make the terminal show what is typed after it', async () => {
  const { client, dataFolder } = await startWithAdmin();
  // Otherwise this would pause the tests.
  const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
  try {
    const answers = [`${ctrlZ}${newPassword}`, newPassword];
    const { ok, hidden } = await run(['reset-password', 'anna'], dataFolder, answers);
    expect(ok).toBe(true);
    // On for both questions, and off once at the end.
    expect(hidden).toEqual([true, false]);
    expect(kill).not.toHaveBeenCalled();
  } finally {
    kill.mockRestore();
  }
  expect(await signInWith(client, newPassword)).toMatchObject([200, {}]);
});

test.each([{ answers: [ctrlC] }, { answers: [newPassword, ctrlC] }])(
  'stopping at question $answers.length changes nothing',
  async ({ answers }) => {
    const { client, database, dataFolder, id } = await startWithAdmin();
    const before = await database.users.find(id);
    expect(await run(['reset-password', 'anna'], dataFolder, answers)).toMatchObject({
      ok: false,
      message: 'Stopped. Nothing has been changed.',
    });
    expect(await database.users.find(id)).toEqual(before);
    expect((await client.getMe()).statusCode).toBe(200);
  },
);

test.each(['active', 'disabled', 'pending'] as const)(
  'a user who is %s can be promoted, and keeps their password',
  async (status) => {
    const { client, database, dataFolder } = await start();
    const { id } = await addUser(database);
    await client.signIn('anna');
    const before = await database.users.update(id, { status });

    const { ok, message } = await run(['promote', 'anna'], dataFolder);
    expect([ok, message]).toEqual([true, expect.stringContaining('anna is now an active admin')]);
    expect(await database.users.find(id)).toEqual({
      ...(before.ok && before.user),
      role: 'admin',
      status: 'active',
    });
    expect((await client.getMe()).statusCode).toBe(401);
    await client.signIn('anna');
    expect((await client.get('/api/v1/admin/users')).statusCode).toBe(200);
  },
);

const everyone = async (database: Database) =>
  database.users.list({ limit: 100, offset: 0, sort: 'username', order: 'asc' });

test('an unknown username, or resetting someone who isn’t an admin, changes nothing', async () => {
  const { client, database, dataFolder } = await startWithAdmin();
  await addUser(database, { username: 'ben' });
  const before = await everyone(database);

  for (const action of ['reset-password', 'promote']) {
    const { ok, message, shown } = await run([action, 'nobody'], dataFolder);
    expect([ok, message]).toEqual([
      false,
      'There is no user with that username. Nothing has been changed.',
    ]);
    expect(shown).toBe('');
  }
  expect(await run(['reset-password', 'ben'], dataFolder)).toMatchObject({
    ok: false,
    message: expect.stringContaining('not an admin') as string,
    shown: '',
  });
  expect(await everyone(database)).toEqual(before);
  expect((await client.getMe()).statusCode).toBe(200);
});

const failed = (reason: string) =>
  `The database failed: ${reason}. The change may be incomplete, so run this again once the database works.`;

test('a database that fails is explained', async () => {
  const { dataFolder } = await startWithAdmin();
  vi.mocked(openDatabase).mockRejectedValueOnce(new DatabaseError('database is locked'));
  expect(await run(['promote', 'anna'], dataFolder)).toMatchObject({
    ok: false,
    message: failed('database is locked'),
  });
});

test('losing the connection before the sessions end is explained, and running it again works', async () => {
  const { client, database, dataFolder } = await startWithAdmin();
  // What PostgreSQL's driver throws, which isn't a `DatabaseError`.
  const lost = new Error('Connection terminated unexpectedly');
  vi.mocked(openDatabase).mockResolvedValueOnce({
    ...database,
    sessions: { ...database.sessions, deleteForUser: () => Promise.reject(lost) },
    close: () => Promise.resolve(),
  });
  const args = ['promote', 'anna'];
  expect(await run(args, dataFolder)).toMatchObject({
    ok: false,
    message: failed('Connection terminated unexpectedly'),
  });
  expect((await client.getMe()).statusCode).toBe(200);

  expect(await run(args, dataFolder)).toMatchObject({ ok: true });
  expect((await client.getMe()).statusCode).toBe(401);
});

const runScript = (args: string[], env: NodeJS.ProcessEnv = {}) =>
  spawnSync(process.execPath, [path.join(import.meta.dirname, 'recover-admin.ts'), ...args], {
    env: { ...process.env, DATABASE_URL: '', DATA_DIR: createFolder(), ...env },
    input: `${newPassword}\n${newPassword}\n`,
    encoding: 'utf8',
    timeout: 20_000,
  });

test.each([
  { args: [] },
  { args: ['reset-password'] },
  { args: ['delete', 'anna'] },
  { args: ['reset-password', 'anna', newPassword] },
])('wrong arguments are answered with how to use it: $args.length', ({ args }) => {
  const { status, stdout, stderr } = runScript(args);
  expect([status, stdout]).toEqual([1, '']);
  expect(stderr).toContain('reset-password <username>');
  expect(stderr).not.toContain(newPassword);
});

test('without a terminal, it stops with one clear line', () => {
  const piped = runScript(['reset-password', 'anna']);
  expect([piped.status, piped.stdout]).toEqual([1, '']);
  expect(piped.stderr).toMatch(/^The password has to be typed in a terminal\..*\n$/);
});

test('with a wrong setting, it stops with one clear line', () => {
  const wrong = runScript(['promote', 'anna'], { DATABASE_URL: 'nonsense' });
  expect([wrong.status, wrong.stdout]).toEqual([1, '']);
  expect(wrong.stderr).toMatch(/^DATABASE_URL must be .*\n$/);
});
