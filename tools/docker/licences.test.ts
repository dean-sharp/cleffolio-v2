import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { collectLicences, readPackages } from './licences.ts';

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'cleffolio-licences-'));
  mkdirSync(path.join(root, 'added'));
});
afterEach(() => {
  rmSync(root, { recursive: true });
});

function write(file: string, text: string): void {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
}

/** Collects from one package, `@a/b` 1.2.3, with these files. */
function collect(files: Record<string, string>): string {
  write('package/package.json', JSON.stringify({ name: '@a/b', version: '1.2.3' }));
  for (const [file, text] of Object.entries(files)) write(`package/${file}`, text);
  const listed = [{ name: '@a/b', versions: ['1.2.3'], paths: [path.join(root, 'package')] }];
  return collectLicences(readPackages(JSON.stringify({ MIT: listed })), path.join(root, 'added'));
}

test('a package’s own texts are used, including those of files inside it', () => {
  const text = collect({
    'LICENSE.md': 'own licence',
    'dist/font/Font-OFL.txt': 'font licence',
    'dist/font/Font-OFL-FAQ.txt': 'questions',
    'node_modules/c/LICENSE': 'another package',
    'license.js': 'code',
  });
  expect(text).toContain('@a/b@1.2.3\nLicence: MIT\n');
  expect(text).toContain('own licence\n\nfont licence\n');
  expect(text).not.toMatch(/questions|another package|code/);
});

test('an added text is used as well', () => {
  write('added/@a__b@1.2.3.txt', 'added licence');
  expect(collect({})).toContain('added licence');
  expect(collect({ LICENSE: 'own licence' })).toContain('own licence\n\nadded licence');
});

test('a package without a text is refused', () => {
  expect(() => collect({ 'README.md': '' })).toThrow('No licence text in @a/b@1.2.3');
});

test('a package with a text only for something inside it is refused', () => {
  expect(() => collect({ 'dist/font/Font-OFL.txt': 'font licence' })).toThrow(
    'No licence text in @a/b@1.2.3',
  );
});

test('an added text for a version that isn’t used is refused', () => {
  write('added/@a__b@1.2.2.txt', 'old licence');
  expect(() => collect({ LICENSE: 'own licence' })).toThrow('@a__b@1.2.2.txt');
});
