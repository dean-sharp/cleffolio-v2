/** Runs inside the Docker image, started by `docker/image.test.ts`. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const app = path.join(import.meta.dirname, '../../..');

/** Such as `sharp@0.35.6`, for every npm package in the image. */
function installedPackages(): string[] {
  const store = path.join(app, 'node_modules/.pnpm');
  return readdirSync(store)
    .map((entry) => path.join(store, entry, 'node_modules'))
    .filter((folder) => existsSync(folder))
    .flatMap((folder) =>
      readdirSync(folder)
        .filter((name) => !name.startsWith('.'))
        .flatMap((name) =>
          name.startsWith('@')
            ? readdirSync(path.join(folder, name)).map((rest) => path.join(folder, name, rest))
            : [path.join(folder, name)],
        ),
    )
    .map((folder) => {
      const file = readFileSync(path.join(folder, 'package.json'), 'utf8');
      const { name, version } = JSON.parse(file) as { name: string; version: string };
      return `${name}@${version}`;
    });
}

void test('every npm package has its licence in one file', () => {
  const lines = new Set(
    readFileSync(path.join(app, 'THIRD-PARTY-LICENCES.txt'), 'utf8').split('\n'),
  );
  const packages = [...new Set(installedPackages())];
  assert.ok(packages.length > 50, 'the packages were not found');
  assert.deepEqual(
    packages.filter((name) => !lines.has(name)),
    [],
  );
  // Inside the web app's files, so not installed.
  assert.ok([...lines].some((line) => line.startsWith('react-dom@')));
});

void test('every Debian package has its licence beside it', () => {
  const packages = execFileSync('dpkg-query', ['--show', '--showformat', '${Package}\n'], {
    encoding: 'utf8',
  })
    .trim()
    .split('\n');
  assert.ok(packages.includes('poppler-utils'));
  assert.deepEqual(
    packages.filter((name) => !existsSync(`/usr/share/doc/${name}/copyright`)),
    [],
  );
});

void test('Cleffolio, Node.js and Bravura have theirs', () => {
  const files = {
    [path.join(app, 'LICENSE')]: 'Apache License',
    '/usr/local/share/doc/node/LICENSE': 'Node.js is licensed for use as follows',
    '/usr/local/share/fonts/bravura/OFL.txt': 'SIL OPEN FONT LICENSE',
  };
  for (const [file, text] of Object.entries(files)) {
    assert.ok(readFileSync(file, 'utf8').includes(text), file);
  }
});

void test('alphaTab’s newer sounds, whose licence is not allowed, are left out', () => {
  const files = readdirSync(app, { recursive: true, encoding: 'utf8' });
  const sounds = files.filter((file) => /\.sf[23]$/.test(file)).map((file) => path.basename(file));
  // The older ones are allowed. Finding them shows that this looks in the right place.
  assert.ok(sounds.includes('sonivox.sf3'));
  // The web app's build adds a hash to the name.
  assert.deepEqual(
    sounds.filter((file) => !file.startsWith('sonivox')),
    [],
  );
  const licences = readFileSync(path.join(app, 'THIRD-PARTY-LICENCES.txt'), 'utf8');
  assert.ok(!licences.includes('GeneralUser GS'));
});
