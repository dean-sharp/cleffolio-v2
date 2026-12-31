/**
 * Tests the Docker image and the example files, following the steps in the README. `pnpm test:docker`
 * builds the image first. It needs port 3000, and leaves a Cleffolio that is installed here alone.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';

const repoRoot = path.resolve(import.meta.dirname, '..');
const appUrl = 'http://127.0.0.1:3000';

interface Installation {
  folder: string;
  compose: (...args: string[]) => string;
  /** Runs a script in the app's container, with `db` as its open database. */
  withDatabase: (script: string) => string;
}

/** Copies the example files as a user would. Everything it starts is removed after the test. */
function install(t: TestContext): Installation {
  const folder = mkdtempSync(path.join(tmpdir(), 'cleffolio-docker-'));
  copyFileSync(
    path.join(repoRoot, 'docker-compose.example.yml'),
    path.join(folder, 'docker-compose.yml'),
  );
  copyFileSync(path.join(repoRoot, '.env.example'), path.join(folder, '.env'));

  // Settings from here would win over the ones in `.env`.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^(COMPOSE|POSTGRES)_/.test(name)),
  );
  const compose = (...args: string[]) =>
    // A project of its own, so that cleaning up can't delete anyone's music.
    execFileSync(
      'docker',
      ['compose', '--project-name', path.basename(folder).toLowerCase(), ...args],
      {
        cwd: folder,
        env,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit'],
      },
    );

  t.after(() => {
    try {
      compose('--profile', '*', 'down', '--volumes', '--timeout', '5');
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  const withDatabase = (script: string) => {
    const code = `
      import { readConfig } from '/app/apps/api/src/config.ts';
      import { openDatabase } from '/app/packages/db/src/index.ts';
      const db = await openDatabase(readConfig(process.env).database);
      ${script}
      await db.close();`;
    return compose('exec', '-T', 'app', 'node', '--input-type=module', '--eval', code).trim();
  };
  return { folder, compose, withDatabase };
}

/** `--wait` succeeds once the image's health check does. */
const start = ({ compose }: Installation) =>
  compose('up', '--detach', '--no-build', '--wait', '--wait-timeout', '120');

void test('the example files work unedited, and data survives a new container', async (t) => {
  const installation = install(t);
  const { compose, withDatabase } = installation;
  start(installation);

  assert.equal((await fetch(`${appUrl}/api/health/ready`)).status, 200);
  assert.match(await (await fetch(appUrl)).text(), /<title>Cleffolio/);
  assert.notEqual(compose('exec', '-T', 'app', 'id', '--user').trim(), '0');
  const container = compose('ps', '--quiet', 'app');
  const healthCheck = execFileSync(
    'docker',
    ['inspect', '--format', '{{json .Config.Healthcheck.Test}}', container.trim()],
    { encoding: 'utf8' },
  );
  assert.match(healthCheck, /\/api\/health\/ready/);

  // As a browser would over plain HTTP, which sends no cookie that is only for HTTPS.
  const post = (url: string, body: object) =>
    fetch(`${appUrl}/api/v1/auth/${url}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: appUrl },
      body: JSON.stringify(body),
    });
  const account = { username: 'docker-test', password: `${randomUUID()} Aa1` };
  assert.equal((await post('setup', account)).status, 201);
  const signedIn = await post('sign-in', { ...account, keepSignedIn: true });
  assert.equal(signedIn.status, 200);
  const [cookie = ''] = signedIn.headers.getSetCookie();
  assert.match(cookie, /HttpOnly/);
  assert.doesNotMatch(cookie, /Secure/);

  withDatabase(`await db.settings.set('docker-test', 'kept');`);
  compose('exec', '-T', 'app', 'sh', '-c', 'mkdir /data/library && echo kept > /data/library/file');
  compose('down');
  start(installation);

  assert.notEqual(compose('ps', '--quiet', 'app'), container);
  assert.equal(withDatabase(`console.log(await db.settings.get('docker-test'));`), 'kept');
  assert.equal(compose('exec', '-T', 'app', 'cat', '/data/library/file').trim(), 'kept');
});

void test('the PostgreSQL section works as it says', (t) => {
  const installation = install(t);
  const file = path.join(installation.folder, '.env');
  const env = readFileSync(file, 'utf8')
    .replace('# COMPOSE_PROFILES=', 'COMPOSE_PROFILES=')
    .replace('# POSTGRES_PASSWORD=', 'POSTGRES_PASSWORD=test')
    .replace('# DATABASE_URL=', 'DATABASE_URL=');
  writeFileSync(file, env);
  start(installation);

  installation.withDatabase(`await db.settings.set('docker-test', 'kept');`);
  const query = `SELECT value FROM settings WHERE key = 'docker-test'`;
  const psql = ['psql', '--username', 'cleffolio', '--tuples-only', '--command', query];
  assert.equal(installation.compose('exec', '-T', 'db', ...psql).trim(), 'kept');
});

void test('the Traefik section works as it says', (t) => {
  const { folder, compose } = install(t);
  const file = path.join(folder, 'docker-compose.yml');
  let inSection = false;
  const lines = readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => {
      if (/^ *# (Traefik, \d of 2|address and the names)/.test(line)) {
        inSection = true;
        return line;
      }
      if (!/^ *# /.test(line)) inSection = false;
      return inSection ? line.replace('# ', '') : line;
    });
  writeFileSync(file, lines.join('\n'));

  const config = JSON.parse(compose('config', '--format', 'json')) as {
    services: { app: { labels: Record<string, string>; networks: Record<string, unknown> } };
    networks: Record<string, { external?: boolean }>;
  };
  const { labels, networks } = config.services.app;
  assert.equal(labels['traefik.enable'], 'true');
  assert.equal(labels['traefik.http.services.cleffolio.loadbalancer.server.port'], '3000');
  assert.deepEqual(Object.keys(networks).sort(), ['default', 'traefik']);
  assert.equal(config.networks.traefik?.external, true);
});

void test('the tests that run inside the image pass', () => {
  const mount = (folder: string) => [
    '--volume',
    `${path.join(repoRoot, folder)}:/app/${folder}:ro`,
  ];
  const mounts = [...mount('apps/api/container'), ...mount('fixtures')];
  const command = ['node', '--test', '/app/apps/api/container/*.test.ts'];
  execFileSync('docker', ['run', '--rm', ...mounts, 'cleffolio', ...command], { stdio: 'inherit' });
});
